package managerauth

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// Wrong-code lock, per store and manager: 5 wrong codes lock a manager for 10 minutes.
const (
	MaxAttempts = 5
	LockWindow  = 10 * time.Minute
)

var (
	ErrAlreadyActive  = errors.New("تطبيق المصادقة مربوط بالفعل. ألغِ الربط أولًا لإعادة الربط.")
	ErrNoPendingSetup = errors.New("ابدأ ربط تطبيق المصادقة أولًا.")
	ErrNotLinked      = errors.New("هذا المدير غير مربوط بتطبيق مصادقة.")
)

// Results and reasons written to the audit log.
const (
	ResultAccepted = "accepted"
	ResultRejected = "rejected"
	ResultLocked   = "locked"

	ReasonOK      = "ok"
	ReasonMissing = "missing_code"
	ReasonWrong   = "wrong_code"
	ReasonReused  = "reused_code"
	ReasonLocked  = "locked"
)

// Person is who acts (the employee) or who approves (the manager).
type Person struct {
	UserID uuid.UUID
	Name   string
}

// Request is one approval attempt.
type Request struct {
	Action   Action
	EntityID string
	Code     string
}

// Decision is the outcome of an approval attempt.
type Decision struct {
	Fallback    bool // the store has no active manager: only the owner may act (gate.go)
	Result      string
	Reason      string
	Manager     Person
	LockedUntil time.Time
}

// Accepted reports whether the action may run.
func (d Decision) Accepted() bool { return d.Result == ResultAccepted }

// Store keeps manager secrets, wrong-code locks and the audit log; every query runs in the
// store's tenant transaction with an explicit tenant filter.
type Store struct {
	pool *pgxpool.Pool
	seal *sealer
	now  func() time.Time
}

// NewStore returns the store; appSecret is the application key (APP_SECRET) that encrypts secrets.
func NewStore(pool *pgxpool.Pool, appSecret string) (*Store, error) {
	s, err := newSealer(appSecret)
	if err != nil {
		return nil, err
	}
	return &Store{pool: pool, seal: s, now: time.Now}, nil
}

// SetClock replaces the clock (tests).
func (s *Store) SetClock(now func() time.Time) { s.now = now }

type manager struct {
	Person
	secretEnc   []byte
	lastStep    int64
	lastActor   *uuid.UUID // who used the code of lastStep, and for which action
	lastAction  string
	failed      int
	lockedUntil *time.Time
}

func (m manager) locked(now time.Time) bool {
	return m.lockedUntil != nil && now.Before(*m.lockedUntil)
}

// sameApproval reports whether the code of lastStep was used by this employee for this action.
func (m manager) sameApproval(by Person, action Action) bool {
	return m.lastActor != nil && *m.lastActor == by.UserID && by.UserID != uuid.Nil && m.lastAction == string(action)
}

// StartSetup gives the manager a new secret (pending until confirmed). The secret and URI are
// returned only here, once.
func (s *Store) StartSetup(ctx context.Context, tid uuid.UUID, me Person) (secret, uri string, err error) {
	secret, uri, err = newKey(me.Name)
	if err != nil {
		return "", "", err
	}
	enc, err := s.seal.seal(tid, me.UserID, secret)
	if err != nil {
		return "", "", err
	}
	err = db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		tag, err := tx.Exec(ctx, `INSERT INTO manager_totp (tenant_id, user_id, secret_enc, status, created_at)
			VALUES ($1, $2, $3, 'pending', $4)
			ON CONFLICT (tenant_id, user_id) DO UPDATE SET secret_enc = EXCLUDED.secret_enc,
				last_step = 0, last_actor_id = NULL, last_action = '', failed_attempts = 0, locked_until = NULL, created_at = EXCLUDED.created_at
			WHERE manager_totp.tenant_id = $1 AND manager_totp.status = 'pending'`, tid, me.UserID, enc, s.now())
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return ErrAlreadyActive
		}
		return nil
	})
	if err != nil {
		return "", "", err
	}
	return secret, uri, nil
}

// ConfirmSetup activates the manager's pending secret with the first code from the app.
func (s *Store) ConfirmSetup(ctx context.Context, tid uuid.UUID, me Person, code string) (Decision, error) {
	var d Decision
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var m manager
		var status string
		err := tx.QueryRow(ctx, `SELECT secret_enc, status, last_step, failed_attempts, locked_until
			FROM manager_totp WHERE tenant_id = $1 AND user_id = $2 FOR UPDATE`, tid, me.UserID).
			Scan(&m.secretEnc, &status, &m.lastStep, &m.failed, &m.lockedUntil)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNoPendingSetup
		}
		if err != nil {
			return err
		}
		if status != "pending" {
			return ErrAlreadyActive
		}
		m.Person = me
		now := s.now()
		d, err = s.check(ctx, tx, tid, []manager{m}, me, ActionManagerEnable, code, now)
		if err != nil {
			return err
		}
		if d.Accepted() {
			if _, err := tx.Exec(ctx, `UPDATE manager_totp SET status = 'active', activated_at = $3
				WHERE tenant_id = $1 AND user_id = $2`, tid, me.UserID, now); err != nil {
				return err
			}
		}
		return s.audit(ctx, tx, tid, me, Request{Action: ActionManagerEnable, EntityID: me.UserID.String()}, d, now)
	})
	return d, err
}

// Reset removes a manager's link (the owner's route); the manager links again from the start.
func (s *Store) Reset(ctx context.Context, tid uuid.UUID, owner Person, target uuid.UUID) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var name string
		err := tx.QueryRow(ctx, `DELETE FROM manager_totp m USING users u
			WHERE m.tenant_id = $1 AND m.user_id = $2 AND u.id = m.user_id AND u.tenant_id = $1
			RETURNING u.name`, tid, target).Scan(&name)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotLinked
		}
		if err != nil {
			return err
		}
		d := Decision{Result: ResultAccepted, Reason: ReasonOK, Manager: Person{UserID: target, Name: name}}
		return s.audit(ctx, tx, tid, owner, Request{Action: ActionManagerReset, EntityID: target.String()}, d, s.now())
	})
}

// Approve checks an approval code for an action against every active manager of the store and
// writes the attempt to the audit log in the same transaction. A store with no active manager
// gets Fallback (only the owner may act) and no audit line.
func (s *Store) Approve(ctx context.Context, tid uuid.UUID, actor Person, req Request) (Decision, error) {
	var d Decision
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT m.user_id, u.name, m.secret_enc, m.last_step, m.last_actor_id, m.last_action, m.failed_attempts, m.locked_until
			FROM manager_totp m JOIN users u ON u.id = m.user_id AND u.tenant_id = m.tenant_id
			WHERE m.tenant_id = $1 AND m.status = 'active' AND u.active
			ORDER BY m.activated_at, m.user_id FOR UPDATE OF m`, tid)
		if err != nil {
			return err
		}
		ms, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (manager, error) {
			var m manager
			err := row.Scan(&m.UserID, &m.Name, &m.secretEnc, &m.lastStep, &m.lastActor, &m.lastAction, &m.failed, &m.lockedUntil)
			return m, err
		})
		if err != nil {
			return err
		}
		if len(ms) == 0 {
			d = Decision{Fallback: true}
			return nil
		}
		now := s.now()
		if req.Code == "" {
			d = Decision{Result: ResultRejected, Reason: ReasonMissing}
		} else if d, err = s.check(ctx, tx, tid, ms, actor, req.Action, req.Code, now); err != nil {
			return err
		}
		return s.audit(ctx, tx, tid, actor, req, d, now)
	})
	return d, err
}

// check matches code against the managers' secrets. A matching code from a locked manager is
// refused; a used code is refused without counting, except that the employee it approved may use it
// again for the same kind of action while it is valid (a batch of deletes needs one code); a wrong code counts
// against every manager not locked yet, and the 5th locks that manager for 10 minutes.
func (s *Store) check(ctx context.Context, tx pgx.Tx, tid uuid.UUID, ms []manager, by Person, action Action, code string, now time.Time) (Decision, error) {
	for _, m := range ms {
		secret, err := s.seal.open(tid, m.UserID, m.secretEnc)
		if err != nil {
			return Decision{}, err
		}
		step, ok := matchStep(secret, code, now)
		if !ok {
			continue
		}
		switch {
		case m.locked(now):
			return Decision{Result: ResultLocked, Reason: ReasonLocked, Manager: m.Person, LockedUntil: *m.lockedUntil}, nil
		case step == m.lastStep && m.sameApproval(by, action):
			return Decision{Result: ResultAccepted, Reason: ReasonOK, Manager: m.Person}, nil
		case step <= m.lastStep:
			return Decision{Result: ResultRejected, Reason: ReasonReused, Manager: m.Person}, nil
		}
		if _, err := tx.Exec(ctx, `UPDATE manager_totp SET last_step = $3, last_actor_id = $4, last_action = $5,
				failed_attempts = 0, locked_until = NULL
			WHERE tenant_id = $1 AND user_id = $2`, tid, m.UserID, step, nullID(by.UserID), string(action)); err != nil {
			return Decision{}, err
		}
		return Decision{Result: ResultAccepted, Reason: ReasonOK, Manager: m.Person}, nil
	}

	// No manager's code matched. Locked managers stay locked; every other one counts a wrong try.
	d := Decision{Result: ResultLocked, Reason: ReasonLocked}
	for _, m := range ms {
		if m.locked(now) {
			d.LockedUntil = earliest(d.LockedUntil, *m.lockedUntil)
			continue
		}
		d.Reason = ReasonWrong
		failed, until := m.failed+1, (*time.Time)(nil)
		if failed >= MaxAttempts {
			t := now.Add(LockWindow)
			failed, until = 0, &t
		}
		if _, err := tx.Exec(ctx, `UPDATE manager_totp SET failed_attempts = $3, locked_until = $4
			WHERE tenant_id = $1 AND user_id = $2`, tid, m.UserID, failed, until); err != nil {
			return Decision{}, err
		}
		if until == nil {
			d.Result = ResultRejected // a manager can still approve: the store is not locked
		} else {
			d.LockedUntil = earliest(d.LockedUntil, *until)
		}
	}
	if d.Result == ResultRejected {
		d.LockedUntil = time.Time{}
	}
	return d, nil
}

func earliest(a, b time.Time) time.Time {
	if a.IsZero() || b.Before(a) {
		return b
	}
	return a
}

func (s *Store) audit(ctx context.Context, tx pgx.Tx, tid uuid.UUID, actor Person, req Request, d Decision, now time.Time) error {
	_, err := tx.Exec(ctx, `INSERT INTO manager_auth_audit (tenant_id, actor_user_id, actor_name, action, entity_type,
			entity_id, result, reason, manager_user_id, manager_name, created_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
		tid, nullID(actor.UserID), actor.Name, string(req.Action), entityOf[req.Action], req.EntityID, d.Result, d.Reason,
		nullID(d.Manager.UserID), d.Manager.Name, now)
	return err
}

func nullID(id uuid.UUID) *uuid.UUID {
	if id == uuid.Nil {
		return nil
	}
	return &id
}

// ManagerStatus is one manager's link state (never the secret).
type ManagerStatus struct {
	UserID      uuid.UUID  `json:"userId"`
	Name        string     `json:"name"`
	Status      string     `json:"status"` // pending | active
	Locked      bool       `json:"locked"`
	CreatedAt   time.Time  `json:"createdAt"`
	ActivatedAt *time.Time `json:"activatedAt"`
}

// Managers lists the store's links.
func (s *Store) Managers(ctx context.Context, tid uuid.UUID) ([]ManagerStatus, error) {
	out := []ManagerStatus{}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT m.user_id, u.name, m.status, m.locked_until, m.created_at, m.activated_at
			FROM manager_totp m JOIN users u ON u.id = m.user_id AND u.tenant_id = m.tenant_id
			WHERE m.tenant_id = $1 AND u.active ORDER BY m.created_at, m.user_id`, tid)
		if err != nil {
			return err
		}
		now := s.now()
		list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (ManagerStatus, error) {
			var m ManagerStatus
			var until *time.Time
			err := row.Scan(&m.UserID, &m.Name, &m.Status, &until, &m.CreatedAt, &m.ActivatedAt)
			m.Locked = until != nil && now.Before(*until)
			return m, err
		})
		out = append(out, list...)
		return err
	})
	return out, err
}

// AuditEntry is one line of the audit log.
type AuditEntry struct {
	ID            uuid.UUID  `json:"id"`
	ActorUserID   *uuid.UUID `json:"actorUserId"`
	ActorName     string     `json:"actorName"`
	Action        string     `json:"action"`
	ActionLabel   string     `json:"actionLabel"`
	EntityType    string     `json:"entityType"`
	EntityID      string     `json:"entityId"`
	Result        string     `json:"result"`
	Reason        string     `json:"reason"`
	ManagerUserID *uuid.UUID `json:"managerUserId"`
	ManagerName   string     `json:"managerName"`
	CreatedAt     time.Time  `json:"createdAt"`
}

// AuditPage is one page of the audit log, newest first.
type AuditPage struct {
	Data     []AuditEntry `json:"data"`
	Total    int          `json:"total"`
	Page     int          `json:"page"`
	PageSize int          `json:"pageSize"`
}

// Audit default and largest page sizes.
const (
	AuditPageSize    = 10
	AuditMaxPageSize = 200
)

// Audit returns one page of the store's audit log.
func (s *Store) Audit(ctx context.Context, tid uuid.UUID, page, pageSize int) (AuditPage, error) {
	if page < 1 {
		page = 1
	}
	if page > 100000 {
		page = 100000
	}
	if pageSize < 1 {
		pageSize = AuditPageSize
	}
	pageSize = min(pageSize, AuditMaxPageSize)
	out := AuditPage{Data: []AuditEntry{}, Page: page, PageSize: pageSize}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		if err := tx.QueryRow(ctx, `SELECT count(*) FROM manager_auth_audit WHERE tenant_id = $1`, tid).Scan(&out.Total); err != nil {
			return err
		}
		rows, err := tx.Query(ctx, `SELECT id, actor_user_id, actor_name, action, entity_type, entity_id, result, reason,
				manager_user_id, manager_name, created_at
			FROM manager_auth_audit WHERE tenant_id = $1
			ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`, tid, pageSize, (page-1)*pageSize)
		if err != nil {
			return err
		}
		list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (AuditEntry, error) {
			var e AuditEntry
			err := row.Scan(&e.ID, &e.ActorUserID, &e.ActorName, &e.Action, &e.EntityType, &e.EntityID, &e.Result,
				&e.Reason, &e.ManagerUserID, &e.ManagerName, &e.CreatedAt)
			e.ActionLabel = Labels[Action(e.Action)]
			return e, err
		})
		out.Data = append(out.Data, list...)
		return err
	})
	return out, err
}
