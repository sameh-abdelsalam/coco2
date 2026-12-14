package webhooks

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"coco/services/api/internal/db"
)

// Worker sends the due deliveries of every store; coco-worker calls RunOnce every few seconds.
type Worker struct {
	pool   *pgxpool.Pool
	sealer *Sealer
	client *http.Client
	// checkURL refuses addresses CoCo Orders will not call (CheckURL); tests replace it to reach a local server.
	checkURL func(string) error
}

func NewWorker(pool *pgxpool.Pool, sealer *Sealer) *Worker {
	return &Worker{pool: pool, sealer: sealer, checkURL: CheckURL, client: &http.Client{Transport: PublicTransport(), Timeout: 15 * time.Second,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}

type due struct {
	id       uuid.UUID
	url      string
	secret   string
	badSeal  bool // the secret did not open (APP_SECRET changed): fail this delivery, never send unsigned
	event    string
	payload  []byte
	attempts int
}

// RunOnce sends every due delivery of every store.
func (w *Worker) RunOnce(ctx context.Context) error {
	rows, err := w.pool.Query(ctx, `SELECT t.id FROM tenants t WHERE `+db.StoreOpen)
	if err != nil {
		return err
	}
	var tenants []uuid.UUID
	for rows.Next() {
		var id uuid.UUID
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		tenants = append(tenants, id)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}
	var errs []error
	for _, tid := range tenants {
		if err := w.runTenant(ctx, tid, time.Now()); err != nil {
			errs = append(errs, fmt.Errorf("tenant %s: %w", tid, err))
		}
	}
	return errors.Join(errs...)
}

func (w *Worker) runTenant(ctx context.Context, tid uuid.UUID, now time.Time) error {
	var list []due
	// Claim the due deliveries (moving next_at ahead), so a second worker never sends one twice.
	err := db.WithTenantTx(ctx, w.pool, tid, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT d.id, e.id, e.url, e.secret_sealed, d.event, d.payload, d.attempts FROM webhook_deliveries d
			JOIN webhook_endpoints e ON e.id = d.endpoint_id
			WHERE d.tenant_id = $1 AND d.status = 'pending' AND d.next_at <= $2 AND e.active ORDER BY d.next_at LIMIT 50 FOR UPDATE OF d SKIP LOCKED`, tid, now)
		if err != nil {
			return err
		}
		for rows.Next() {
			var d due
			var endpoint uuid.UUID
			var sealed []byte
			if err := rows.Scan(&d.id, &endpoint, &d.url, &sealed, &d.event, &d.payload, &d.attempts); err != nil {
				rows.Close()
				return err
			}
			d.secret, err = w.sealer.open(tid, endpoint, sealed)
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
	for _, d := range list {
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
		_, err := tx.Exec(ctx, `UPDATE webhook_deliveries SET status = $3, attempts = $4, response_code = $5, error = $6, next_at = $7
			WHERE tenant_id = $1 AND id = $2`, tid, d.id, status, attempts, code, msg, next)
		return err
	})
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
			ips, err := net.DefaultResolver.LookupIPAddr(ctx, host)
			if err != nil {
				return nil, err
			}
			for _, ip := range ips {
				if PublicIP(ip.IP) {
					return d.DialContext(ctx, network, net.JoinHostPort(ip.IP.String(), port))
				}
			}
			return nil, errors.New("العنوان يشير إلى شبكة خاصة")
		},
		TLSHandshakeTimeout:   5 * time.Second,
		ResponseHeaderTimeout: 10 * time.Second,
	}
}
