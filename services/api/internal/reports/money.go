package reports

import (
	"context"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/money"
)

// The financial report (owner, 2026-11-29), fed by the orders' money ledger: what moved in the
// period by kind and channel, the net, and what the store holds with carriers and owes them now.

// MoneyLine is one kind of movement (and channel) over the period.
type MoneyLine struct {
	Kind    string         `json:"kind"`    // transfer | cod_collected | refund | remittance | compensation | credit | charge
	Channel string         `json:"channel"` // wallet name, cash, ...
	Count   int            `json:"count"`
	Amount  money.Piasters `json:"amount"`
	Fees    money.Piasters `json:"fees"`
}

// CarrierBalance is the store's account with one shipping method now.
type CarrierBalance struct {
	Name    string         `json:"name"`
	Held    money.Piasters `json:"held"`    // cash it collected and did not remit yet
	Owed    money.Piasters `json:"owed"`    // what the store owes it (invoice, paid later)
	Balance money.Piasters `json:"balance"` // prepaid or deposit left
}

// MoneyEntry is one ledger line, for the CSV.
type MoneyEntry struct {
	At          time.Time      `json:"at"`
	OrderNumber string         `json:"orderNumber"`
	Kind        string         `json:"kind"`
	Channel     string         `json:"channel"`
	Amount      money.Piasters `json:"amount"`
	Fee         money.Piasters `json:"fee"`
	Reference   string         `json:"reference"`
	By          string         `json:"by"`
}

// MoneyReport is the period's money and the balances now.
type MoneyReport struct {
	From  string      `json:"from"`
	To    string      `json:"to"`
	Lines []MoneyLine `json:"lines"`
	// In: transfers, cash collected and carrier compensation. Out: refunds. Fees: carrier fees on remittances.
	In       money.Piasters   `json:"in"`
	Refunds  money.Piasters   `json:"refunds"`
	Fees     money.Piasters   `json:"fees"`
	Net      money.Piasters   `json:"net"`
	Remitted money.Piasters   `json:"remitted"` // cash the carriers handed over in the period
	Carriers []CarrierBalance `json:"carriers"`
	Entries  []MoneyEntry     `json:"entries"` // newest first, at most 5000
	// EntriesCapped: the period holds more movements than the cap, so Entries (and the CSV built
	// from it) is the newest 5000 only. Said on the screen, never silently dropped.
	EntriesCapped bool `json:"entriesCapped"`
}

// maxMoneyEntries caps the movements the report and its CSV carry.
const maxMoneyEntries = 5000

// Money reads the ledger lines of [start, end) (by the time the money moved) and the balances now.
func (s *Store) Money(ctx context.Context, tid uuid.UUID, start, end time.Time) (MoneyReport, error) {
	out := MoneyReport{From: start.In(s.loc).Format("2006-01-02"), To: end.Add(-time.Second).In(s.loc).Format("2006-01-02"),
		Lines: []MoneyLine{}, Carriers: []CarrierBalance{}, Entries: []MoneyEntry{}}
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT kind, channel, COUNT(*), COALESCE(SUM(amount_piasters), 0)::bigint, COALESCE(SUM(fee_piasters), 0)::bigint
			FROM order_money_ledger WHERE tenant_id = $1 AND at >= $2 AND at < $3 GROUP BY kind, channel ORDER BY kind, channel`, tid, start, end)
		if err != nil {
			return err
		}
		for rows.Next() {
			var l MoneyLine
			if err := rows.Scan(&l.Kind, &l.Channel, &l.Count, &l.Amount, &l.Fees); err != nil {
				rows.Close()
				return err
			}
			out.Lines = append(out.Lines, l)
			switch l.Kind {
			case "transfer", "cod_collected", "compensation":
				out.In += l.Amount
			case "refund":
				out.Refunds += l.Amount
			case "remittance":
				out.Remitted += l.Amount
			}
			// Every fee is a cost: the carrier's on its remittance and the transfer fee of a refund (owner, 2026-12-14).
			out.Fees += l.Fees
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		out.Net = out.In - out.Refunds - out.Fees
		if err := s.balances(ctx, tx, tid, &out); err != nil {
			return err
		}
		return s.entries(ctx, tx, tid, start, end, &out)
	})
	return out, err
}

func (s *Store) balances(ctx context.Context, tx pgx.Tx, tid uuid.UUID, out *MoneyReport) error {
	byName := map[string]*CarrierBalance{}
	order := []string{}
	get := func(name string) *CarrierBalance {
		if b, ok := byName[name]; ok {
			return b
		}
		b := &CarrierBalance{Name: name}
		byName[name] = b
		order = append(order, name)
		return b
	}
	rows, err := tx.Query(ctx, `SELECT holder, COALESCE(SUM(amount_piasters), 0)::bigint FROM collections
		WHERE tenant_id = $1 AND status = 'held' GROUP BY holder ORDER BY holder`, tid)
	if err != nil {
		return err
	}
	for rows.Next() {
		var name string
		var held money.Piasters
		if err := rows.Scan(&name, &held); err != nil {
			rows.Close()
			return err
		}
		get(name).Held = held
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	// Balances and amounts owed kept on each installed shipping company (carrier billing, pounds in JSON).
	rows, err = tx.Query(ctx, `SELECT name,
			CASE WHEN settings->'billing'->>'owed' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (settings->'billing'->>'owed')::numeric ELSE 0 END,
			CASE WHEN settings->'billing'->>'balance' ~ '^-?[0-9]+(\.[0-9]+)?$' THEN (settings->'billing'->>'balance')::numeric ELSE 0 END
		FROM integrations WHERE tenant_id = $1 AND kind = 'shipping' AND installed ORDER BY number, name`, tid)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var name string
		var owed, balance float64
		if err := rows.Scan(&name, &owed, &balance); err != nil {
			return err
		}
		if owed == 0 && balance == 0 && byName[name] == nil {
			continue
		}
		b := get(name)
		b.Owed, b.Balance = b.Owed+money.FromEGP(owed), b.Balance+money.FromEGP(balance) // two companies with one name add up, never overwrite
	}
	if err := rows.Err(); err != nil {
		return err
	}
	for _, name := range order {
		out.Carriers = append(out.Carriers, *byName[name])
	}
	return nil
}

func (s *Store) entries(ctx context.Context, tx pgx.Tx, tid uuid.UUID, start, end time.Time, out *MoneyReport) error {
	rows, err := tx.Query(ctx, `SELECT l.at, o.order_number, l.kind, l.channel, l.amount_piasters, l.fee_piasters, l.reference, l.actor_by
		FROM order_money_ledger l JOIN orders o ON o.id = l.order_id
		WHERE l.tenant_id = $1 AND l.at >= $2 AND l.at < $3 ORDER BY l.at DESC LIMIT 5001`, tid, start, end)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var e MoneyEntry
		if err := rows.Scan(&e.At, &e.OrderNumber, &e.Kind, &e.Channel, &e.Amount, &e.Fee, &e.Reference, &e.By); err != nil {
			return err
		}
		out.Entries = append(out.Entries, e)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if len(out.Entries) > maxMoneyEntries {
		out.Entries, out.EntriesCapped = out.Entries[:maxMoneyEntries], true
	}
	return nil
}

func (h *Handler) money(w http.ResponseWriter, r *http.Request) {
	start, end, ok := h.periodOf(w, r)
	if !ok {
		return
	}
	m, err := h.store.Money(r.Context(), auth.TenantID(r), start, end)
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"data": m})
}
