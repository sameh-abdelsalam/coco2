package billing

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/db"
	"coco/services/api/internal/mail"
	"coco/services/api/internal/notify"
	"coco/services/api/internal/platformwa"
)

// NoticesEvery is how often the worker looks for subscription messages due.
const NoticesEvery = time.Hour

// Notifier sends the platform WhatsApp subscription templates (platformwa.Sender).
type Notifier interface {
	Ending(ctx context.Context, phone, name, store, date string) error
	Ended(ctx context.Context, phone, name, store, date string) error
	Trial(ctx context.Context, kind, phone, name, store, date string) error
}

// Mailer sends the pay reminder by email (mail.Sender).
type Mailer interface {
	Send(ctx context.Context, m mail.Message) error
}

// Notices are the subscription messages: WhatsApp for the subscription's own events, email for
// the pay reminder (owner 2026-12-08: Meta counts it as marketing). Link is the subscription page.
type Notices struct {
	WA   Notifier
	Mail Mailer
	Link string
}

type notice struct {
	tid                uuid.UUID
	kind, store, owner string
	phone, email       string
	periodEnd          time.Time
	paid               bool // ever paid; a never-paid store gets the free-week wording
}

// dueNotices: 7 days and 1 day before the end, the end (within a week, so an old end is not sent
// late), and a pay reminder by email a day after sign-up for a store that never paid; none already sent.
// The free week (paid_until set at sign-up) gets no "7 days left" on its first day: only the store
// that paid before gets ending7.
const dueNotices = `SELECT t.id, k.kind, t.name, o.name, o.phone, COALESCE(o.email::text, ''),
		COALESCE(t.paid_until, 'epoch'::timestamptz), p.paid
	FROM tenants t
	JOIN LATERAL (SELECT name, phone, email FROM users WHERE tenant_id = t.id AND role = 'owner' AND phone IS NOT NULL
		ORDER BY created_at LIMIT 1) o ON TRUE
	CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM subscription_payments sp WHERE sp.tenant_id = t.id AND sp.status = 'paid') AS paid) p
	CROSS JOIN LATERAL (VALUES
		('ending7', t.paid_until > NOW() + INTERVAL '1 day' AND t.paid_until <= NOW() + INTERVAL '7 days' AND p.paid),
		('ending1', t.paid_until > NOW() AND t.paid_until <= NOW() + INTERVAL '1 day'),
		('ended', t.paid_until <= NOW() AND t.paid_until > NOW() - INTERVAL '7 days'),
		('trial_started', NOT p.paid AND t.paid_until > NOW() AND t.paid_until <= t.created_at + INTERVAL '8 days' AND t.created_at > NOW() - INTERVAL '1 day'),
		('trial3', NOT p.paid AND t.paid_until <= t.created_at + INTERVAL '8 days' AND t.paid_until > NOW() + INTERVAL '1 day' AND t.paid_until <= NOW() + INTERVAL '3 days'),
		('pay', NOT p.paid AND t.created_at <= NOW() - INTERVAL '1 day' AND t.created_at > NOW() - INTERVAL '7 days'),
		('closing', t.paid_until <= NOW() - INTERVAL '2 days' AND t.paid_until > NOW() - INTERVAL '3 days'),
		('deleting', t.paid_until <= NOW() - CASE WHEN p.paid THEN ` + purgePaid + ` ELSE ` + purgeTrial + ` END + INTERVAL '7 days'
			AND t.paid_until > NOW() - CASE WHEN p.paid THEN ` + purgePaid + ` ELSE ` + purgeTrial + ` END)) k(kind, due)
	WHERE k.due AND t.status NOT IN ('suspended', 'blocked')
		AND NOT EXISTS (SELECT 1 FROM subscription_notices n
			WHERE n.tenant_id = t.id AND n.kind = k.kind AND n.period_end = COALESCE(t.paid_until, 'epoch'::timestamptz))
	LIMIT 500`

// SendNotices sends every subscription message due. Each is claimed in subscription_notices before
// it is sent, so two workers never send it twice; a failed send gives the claim back for the next run.
// shortcut: a process stopped between the claim and the send loses that one message; add a sent flag if it matters.
func (s *Store) SendNotices(ctx context.Context, n Notices, log *slog.Logger) error {
	var due []notice
	err := s.platformTx(ctx, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, dueNotices)
		if err != nil {
			return err
		}
		due, err = pgx.CollectRows(rows, func(r pgx.CollectableRow) (notice, error) {
			var x notice
			err := r.Scan(&x.tid, &x.kind, &x.store, &x.owner, &x.phone, &x.email, &x.periodEnd, &x.paid)
			return x, err
		})
		return err
	})
	if err != nil {
		return err
	}
	for _, x := range due {
		tag, err := s.pool.Exec(ctx, `INSERT INTO subscription_notices (tenant_id, kind, period_end) VALUES ($1, $2, $3)
			ON CONFLICT DO NOTHING`, x.tid, x.kind, x.periodEnd)
		if err != nil {
			// One store's failed claim must not stop every other store's message this run.
			log.Error("subscription notice claim", "tenant", x.tid, "kind", x.kind, "err", err)
			continue
		}
		if tag.RowsAffected() == 0 {
			continue
		}
		// The bell too, so the dashboard says it even when the message or email does not arrive.
		if err := db.WithTenantTx(ctx, s.pool, x.tid, func(tx pgx.Tx) error {
			title := map[string]string{"ending7": "ينتهي الاشتراك خلال 7 أيام", "ending1": "ينتهي الاشتراك غدًا",
				"ended": "انتهى الاشتراك", "pay": "لم يُفعّل الاشتراك بعد",
				"trial_started": "بدأت الفترة التجريبية", "trial3": "تنتهي الفترة التجريبية خلال 3 أيام",
				"closing": "يُغلق المتجر غدًا إذا لم يُدفع الاشتراك", "deleting": "تُحذف بيانات المتجر خلال 7 أيام"}[x.kind]
			body := ""
			if x.kind == "ended" || x.kind == "ending1" || x.kind == "ending7" || x.kind == "trial_started" || x.kind == "trial3" {
				body = "تاريخ نهاية الفترة " + platformwa.Day(x.periodEnd)
			}
			return notify.AddInTx(ctx, tx, x.tid, notify.KindBilling, title, body, "/settings/subscription",
				"plan:"+x.kind+":"+x.periodEnd.Format("2006-01-02"))
		}); err != nil {
			log.Error("subscription bell", "tenant", x.tid, "err", err)
		}
		if err := sendNotice(ctx, n, x); err != nil {
			log.Error("subscription notice", "tenant", x.tid, "kind", x.kind, "err", err)
			_, _ = s.pool.Exec(ctx, `DELETE FROM subscription_notices WHERE tenant_id = $1 AND kind = $2 AND period_end = $3`, x.tid, x.kind, x.periodEnd)
		}
	}
	return nil
}

func sendNotice(ctx context.Context, n Notices, x notice) error {
	if x.kind == "pay" || x.kind == "closing" || x.kind == "deleting" {
		if n.Mail == nil {
			return errors.New("billing: notice mailer is not set")
		}
	} else if n.WA == nil {
		return errors.New("billing: notice WhatsApp sender is not set")
	}
	switch x.kind {
	case "pay":
		if x.email == "" {
			return nil
		}
		m, err := payReminderEmail(x.email, x.owner, x.store, n.Link)
		if err != nil {
			return err
		}
		return n.Mail.Send(ctx, m)
	case "closing", "deleting":
		if x.email == "" {
			return nil
		}
		m, err := lockEmail(x.kind, x.email, x.owner, x.store, n.Link)
		if err != nil {
			return err
		}
		return n.Mail.Send(ctx, m)
	case "trial_started":
		return n.WA.Trial(ctx, "started", x.phone, x.owner, x.store, platformwa.Day(x.periodEnd))
	// Meta made cocoorders_trial_ending and _ended MARKETING (2026-12-11): the free week ends with the
	// approved plan notices, which read the same for it.
	case "ended":
		return n.WA.Ended(ctx, x.phone, x.owner, x.store, platformwa.Day(x.periodEnd))
	default:
		return n.WA.Ending(ctx, x.phone, x.owner, x.store, platformwa.Day(x.periodEnd))
	}
}
