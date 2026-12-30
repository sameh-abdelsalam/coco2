package webhooks

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/notify"
)

// Cleanup deletes answered deliveries older than 30 days: each holds an order with its customer's
// details. One still waiting stays. Runs hourly in the worker.
func Cleanup(ctx context.Context, pool *pgxpool.Pool) error {
	return db.CleanStores(ctx, pool, `DELETE FROM webhook_deliveries WHERE tenant_id = $1 AND status <> 'pending' AND created_at < NOW() - INTERVAL '30 days'`)
}

// Worker sends the due deliveries of every store; coco-worker calls RunOnce every few seconds.
type Worker struct {
	pool   *pgxpool.Pool
	sealer *Sealer
	client *http.Client
	// checkURL refuses addresses CoCo Orders will not call (CheckURL); tests replace it to reach a local server.
	checkURL func(string) error
	due      db.DueList
	turn     time.Duration // db.StoreTurn; tests shorten it
}

func NewWorker(pool *pgxpool.Pool, sealer *Sealer) *Worker {
	return &Worker{pool: pool, sealer: sealer, checkURL: CheckURL, turn: db.StoreTurn,
		due: db.DueList{Table: "webhooks_due", Has: `EXISTS (SELECT 1 FROM webhook_deliveries d JOIN webhook_endpoints e ON e.id = d.endpoint_id
			WHERE d.tenant_id = $1 AND d.status = 'pending' AND e.active)`},
		client: &http.Client{Transport: PublicTransport(), Timeout: 15 * time.Second,
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

// tellAfter is the failed attempt that tells the merchant, about 6 minutes after the first: a short
// restart of their website is not worth a notification. One a day for each address.
const tellAfter = 3

type due struct {
	id       uuid.UUID
	endpoint uuid.UUID
	url      string
	secret   string
	badSeal  bool // the secret did not open (APP_SECRET changed): fail this delivery, never send unsigned
	event    string
	payload  []byte
	nextAt   time.Time
	attempts int
}

// RunOnce sends every due delivery of the stores with deliveries waiting (webhooks_due).
func (w *Worker) RunOnce(ctx context.Context) error {
	if err := w.due.Check(ctx, w.pool); err != nil {
		return err
	}
	tenants, err := w.due.Stores(ctx, w.pool, 0)
	if err != nil {
		return err
	}
	return errors.Join(db.EachStore(ctx, "webhooks store", tenants, func(ctx context.Context, tid uuid.UUID) error {
		return errors.Join(w.runTenant(ctx, tid, time.Now()), w.due.Done(ctx, w.pool, tid, w.due.Has))
	})...)
}

func (w *Worker) runTenant(ctx context.Context, tid uuid.UUID, now time.Time) error {
	var list []due
	// Claim the due deliveries (moving next_at ahead), so a second worker never sends one twice.
	err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT d.id, e.id, e.url, e.secret_sealed, d.event, d.payload, d.attempts, d.next_at FROM webhook_deliveries d
			JOIN webhook_endpoints e ON e.id = d.endpoint_id
			WHERE d.tenant_id = $1 AND d.status = 'pending' AND d.next_at <= $2 AND e.active ORDER BY d.next_at LIMIT 50 FOR UPDATE OF d SKIP LOCKED`, tid, now)
		if err != nil {
			return err
		}
		for rows.Next() {
			var d due
			var sealed []byte
			if err := rows.Scan(&d.id, &d.endpoint, &d.url, &sealed, &d.event, &d.payload, &d.attempts, &d.nextAt); err != nil {
				rows.Close()
				return err
			}
			d.secret, err = w.sealer.open(tid, d.endpoint, sealed)
			d.badSeal = err != nil
			list = append(list, d)
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return err
		}
		for _, d := range list {
			// The claim must outlast the whole batch: 50 deliveries sent one by one, each up to
			// the 15s client timeout, is over 12 minutes — at 2 minutes a second worker claimed
			// the tail and the merchant's system received those events twice.
			if _, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET next_at = $3 WHERE tenant_id = $1 AND id = $2`, tid, d.id, now.Add(15*time.Minute)); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	if len(list) > 0 {
		defer events.Publish(tid, "webhooks.changed", nil) // the open log shows the answers
	}
	began := time.Now()
	for i, d := range list {
		if time.Since(began) > w.turn {
			return w.putBack(ctx, tid, list[i:])
		}
		// Each delivery is signed and recorded at its own time: the batch can take minutes,
		// and a signature stamped at the batch start is already old when the tail is sent
		// (receivers refuse old signatures), with its backoff already past.
		at := time.Now()
		code, sendErr := w.send(ctx, d, at)
		if err := w.record(ctx, tid, d, code, sendErr, at); err != nil {
			return err
		}
	}
	return nil
}

// putBack ends the claim of the deliveries the store's turn did not reach: they are due again at once.
func (w *Worker) putBack(ctx context.Context, tid uuid.UUID, left []due) error {
	ids, was := make([]uuid.UUID, len(left)), make([]time.Time, len(left))
	for i, d := range left {
		ids[i], was[i] = d.id, d.nextAt
	}
	return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		// Their own times, so an older event still goes before one queued meanwhile.
		_, err := tx.Exec(ctx, `UPDATE webhook_deliveries d SET next_at = x.at FROM unnest($2::uuid[], $3::timestamptz[]) x(id, at)
			WHERE d.tenant_id = $1 AND d.id = x.id AND d.status = 'pending'`, tid, ids, was)
		return err
	})
}

// Send makes one signed call; a 2xx answer is a success.
func (w *Worker) send(ctx context.Context, d due, now time.Time) (int, error) {
	if d.badSeal {
		return 0, errors.New("تعذّر فتح سر العنوان، احذفه وأضفه من جديد")
	}
	if err := w.checkURL(d.url); err != nil {
		return 0, errors.New("العنوان غير مسموح: يجب أن يكون عنوان https على الإنترنت")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, d.url, bytes.NewReader(d.payload))
	if err != nil {
		return 0, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("User-Agent", "coco-webhooks/1")
	req.Header.Set("X-Coco-Event", d.event)
	req.Header.Set("X-Coco-Delivery", d.id.String())
	req.Header.Set("X-Coco-Signature", Sign(d.secret, now, d.payload))
	res, err := w.client.Do(req)
	if err != nil {
		return 0, err
	}
	defer res.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 64<<10))
	if res.StatusCode < 200 || res.StatusCode > 299 {
		return res.StatusCode, fmt.Errorf("أجاب الخادم بالرمز %d", res.StatusCode)
	}
	return res.StatusCode, nil
}

func (w *Worker) record(ctx context.Context, tid uuid.UUID, d due, code int, sendErr error, now time.Time) error {
	return db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		attempts := d.attempts + 1
		if sendErr == nil {
			_, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET status = 'sent', attempts = $3, response_code = $4, error = '', sent_at = $5
				WHERE tenant_id = $1 AND id = $2`, tid, d.id, attempts, code, now)
			return err
		}
		status, next := "pending", now.Add(Backoff(attempts))
		if attempts >= MaxAttempts {
			status = "failed"
		}
		msg := truncateUTF8(sendErr.Error(), 300)
		if _, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET status = $3, attempts = $4, response_code = $5, error = $6, next_at = $7
			WHERE tenant_id = $1 AND id = $2`, tid, d.id, status, attempts, code, msg, next); err != nil || attempts < tellAfter {
			return err
		}
		return notify.AddInTx(ctx, tx, tid, notify.KindWebhook, "موقعك المربوط لا يستقبل الإشعارات",
			"لم يستجب العنوان "+d.url+" بعد عدة محاولات. راجع الموقع أو العنوان.", "/settings/store-connection",
			"webhook:"+d.endpoint.String()+":"+now.UTC().Format(time.DateOnly))
	})
}

// PublicURL accepts a plain web address on the usual ports, for reading what a merchant points at.
func PublicURL(u *url.URL) bool {
	return (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && u.User == nil &&
		(u.Port() == "" || u.Port() == "443" || u.Port() == "80")
}

// firstPublic connects to the first public address that answers: a host often has one that is down.
func firstPublic(ips []net.IPAddr, dial func(ip string) (net.Conn, error)) (net.Conn, error) {
	err := errors.New("العنوان يشير إلى شبكة خاصة")
	for _, ip := range ips {
		if !PublicIP(ip.IP) {
			continue
		}
		var c net.Conn
		if c, err = dial(ip.IP.String()); err == nil {
			return c, nil
		}
	}
	return nil, err
}

// PublicTransport connects only to public addresses: the dialer resolves the host itself, so a name
// that points at a private network is refused even if it changes after the URL was checked.
func PublicTransport() *http.Transport {
	d := &net.Dialer{Timeout: 5 * time.Second}
	return &http.Transport{
		DialContext: func(ctx context.Context, network, addr string) (net.Conn, error) {
			host, port, err := net.SplitHostPort(addr)
			if err != nil {
				return nil, err
			}
			if net.ParseIP(host) == nil && !strings.HasSuffix(host, ".") {
				host += "." // the whole name: without the dot a name that does not exist is tried under the server's own domain
			}
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil {
				return nil, err
			}
			return firstPublic(ips, func(ip string) (net.Conn, error) { return d.DialContext(ctx, network, net.JoinHostPort(ip, port)) })
		},
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 10 * time.Second,
	}
}
