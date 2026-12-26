package orders

import (
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/notify"
	"coco/services/api/internal/platform/ttlcache"
)

// A flood is a sudden wave of store orders from numbers that never received one (owner 2026-12-25):
// far more in ten minutes than the store usually gets, and alike in a way buyers never are. A busy
// ad or a famous post brings many buyers too, each with their own device, address and pace, so the
// number alone never decides.
const (
	floodFloor  = 30               // fewer in ten minutes is never a flood, however quiet the store
	floodTimes  = 8                // times the store's usual ten minutes
	floodPace   = 15 * time.Second // nobody types a name, a phone and an address faster
	usualDays   = 14
	floodSample = 300
)

var usualOrders = ttlcache.New[int](10 * time.Minute)

// waves keeps the answer of a store in a rush: the check reads all its last orders, so asked for every
// order it was the database's heaviest read (crowd test 2026-12-26). A quiet store is asked each time. A second only: a wave that
// starts inside a rush must not pass on the answer before it.
var waves = ttlcache.New[bool](time.Second)

var errQuiet = errors.New("orders: too few orders for a wave") // an error is never kept

// inFlood says whether this order came in such a wave (orders of other devices and
// addresses being saved this very moment are not counted yet; alike ones wait, lockAlike).
func inFlood(s *step, tx pgx.Tx) (bool, error) {
	if d := s.order.CustomerDeliveredOrders; d != nil && *d > 0 {
		return false, nil
	}
	read := func() (bool, error) { return wave(s, tx) }
	is, err := waves.Get(s.tid.String(), read)
	if err != nil && !errors.Is(err, errQuiet) && s.ctx.Err() == nil {
		is, err = read() // the order that was reading it for all of us was cut off
	}
	if errors.Is(err, errQuiet) {
		return false, nil
	}
	return is, err
}

// wave reads the store's last orders of ten minutes. Whether they are alike is read from the newest
// floodSample, so the check costs the same however big the rush is; all of them are only counted.
func wave(s *step, tx pgx.Tx) (bool, error) {
	var all, seen, n, devices, places, fast int // n: from numbers that never received an order
	if err := tx.QueryRow(s.ctx, `WITH last AS MATERIALIZED (SELECT id, order_id, client_ip, user_agent, timed, created_at FROM storefront_carts
			WHERE tenant_id = $1 AND order_id IS NOT NULL AND updated_at > NOW() - INTERVAL '10 minutes' ORDER BY updated_at DESC LIMIT $3)
		SELECT (SELECT COUNT(*) FROM storefront_carts WHERE tenant_id = $1 AND order_id IS NOT NULL AND updated_at > NOW() - INTERVAL '10 minutes'),
			(SELECT COUNT(*) FROM last), COUNT(*), COUNT(DISTINCT CASE WHEN c.client_ip = '' THEN c.id::text ELSE c.client_ip || ' ' || c.user_agent END),
			COUNT(DISTINCT o.customer_address), COUNT(*) FILTER (WHERE c.timed AND o.created_at - c.created_at < $2::interval)
		FROM last c JOIN orders o ON o.tenant_id = $1 AND o.id = c.order_id WHERE COALESCE(o.customer_delivered_orders, 0) = 0`,
		s.tid, floodPace, floodSample).Scan(&all, &seen, &n, &devices, &places, &fast); err != nil {
		return false, err
	}
	if n < floodFloor {
		return false, errQuiet
	}
	if !alike(n, devices, places, fast) {
		return false, nil
	}
	usual, err := usualOrders.Get(s.tid.String(), func() (int, error) {
		var all int
		err := tx.QueryRow(s.ctx, `SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND created_at BETWEEN NOW() - $2::int * INTERVAL '1 day' AND NOW() - INTERVAL '1 hour'`,
			s.tid, usualDays).Scan(&all)
		return all / (usualDays * 24 * 6), err
	})
	return all*n/seen >= usual*floodTimes, err
}

// alike: half the orders share a device, or a third share a written address, or a third were placed
// faster than anyone fills the form.
func alike(n, devices, places, fast int) bool {
	return devices*2 <= n || places*3 <= n*2 || fast*3 >= n
}

// tellFlood rings the merchant's bell once an hour while the wave lasts; its orders ring no bell of
// their own (storefront/checkout.go).
func tellFlood(s *step) error {
	return notify.AddInTx(s.ctx, s.tx, s.tid, notify.KindStoreOrder, "موجة طلبات غير معتادة من أرقام جديدة",
		"الطلبات محفوظة قيد المراجعة، ولم تُرسل لها رسائل تأكيد. راجعها وحدد السليم منها.", "/suspect-orders",
		"flood:"+s.now.UTC().Format("2006010215"))
}
