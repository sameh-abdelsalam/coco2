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
	floodFloor = 30               // fewer in ten minutes is never a flood, however quiet the store
	floodTimes = 8                // times the store's usual ten minutes
	floodPace  = 15 * time.Second // nobody types a name, a phone and an address faster
	usualDays  = 14
)

var usualOrders = ttlcache.New[int](10 * time.Minute)

// waves keeps the answer of a store in a rush: the check reads all its last orders, so asked for every
// order it was the database's heaviest read (crowd test 2026-12-26). A quiet store is asked each time.
var waves = func() *ttlcache.Cache[waveAnswer] {
	c := ttlcache.New[waveAnswer](10 * time.Second)
	c.Life = waveAnswer.life
	return c
}()

type waveAnswer struct {
	is   bool
	room int // how many alike orders more would make it a wave
}

// life: a script adds at most some 150 orders a second to one store, so an answer far from turning
// holds longer, and one near it (or a wave, which may end) a second only.
func (a waveAnswer) life() time.Duration {
	return max(time.Duration(a.room)*time.Second/150, time.Second)
}

var errQuiet = errors.New("orders: too few orders for a wave") // an error is never kept

// inFlood says whether this order came in such a wave (orders of other devices and
// addresses being saved this very moment are not counted yet; alike ones wait, lockAlike).
func inFlood(s *step, tx pgx.Tx) (bool, error) {
	if d := s.order.CustomerDeliveredOrders; d != nil && *d > 0 {
		return false, nil
	}
	read := func() (waveAnswer, error) { return wave(s, tx) }
	got, err := waves.Get(s.tid.String(), read)
	if err != nil && !errors.Is(err, errQuiet) && s.ctx.Err() == nil {
		got, err = read() // the order that was reading it for all of us was cut off
	}
	if errors.Is(err, errQuiet) {
		return false, nil
	}
	return got.is, err
}

// wave reads the store's last ten minutes of orders from new numbers. Each cart looks up its own order
// (OFFSET 0 keeps it so): the planner took the store's orders first and read all the carts again for
// each, 0.9 s of every order in a rush (2027-01-02).
func wave(s *step, tx pgx.Tx) (waveAnswer, error) {
	var n, devices, places, fast int
	if err := tx.QueryRow(s.ctx, `SELECT COUNT(*), COUNT(DISTINCT CASE WHEN c.client_ip = '' THEN c.id::text ELSE c.client_ip || ' ' || c.user_agent END), COUNT(DISTINCT o.customer_address),
			COUNT(*) FILTER (WHERE c.timed AND o.created_at - c.created_at < $2::interval)
		FROM storefront_carts c CROSS JOIN LATERAL (SELECT customer_address, customer_delivered_orders, created_at FROM orders
			WHERE tenant_id = $1 AND id = c.order_id OFFSET 0) o
		WHERE c.tenant_id = $1 AND c.order_id IS NOT NULL AND c.updated_at > NOW() - INTERVAL '10 minutes'
			AND COALESCE(o.customer_delivered_orders, 0) = 0`, s.tid, floodPace).Scan(&n, &devices, &places, &fast); err != nil {
		return waveAnswer{}, err
	}
	if n < floodFloor {
		return waveAnswer{}, errQuiet
	}
	if !alike(n, devices, places, fast) {
		return waveAnswer{room: room(n, devices, places, fast)}, nil
	}
	usual, err := usualOrders.Get(s.tid.String(), func() (int, error) {
		var all int
		err := tx.QueryRow(s.ctx, `SELECT COUNT(*) FROM orders WHERE tenant_id = $1 AND created_at BETWEEN NOW() - $2::int * INTERVAL '1 day' AND NOW() - INTERVAL '1 hour'`,
			s.tid, usualDays).Scan(&all)
		return all / (usualDays * 24 * 6), err
	})
	return waveAnswer{is: n >= usual*floodTimes}, err
}

// alike: half the orders share a device, or a third share a written address, or a third were placed
// faster than anyone fills the form.
func alike(n, devices, places, fast int) bool {
	return devices*2 <= n || places*3 <= n*2 || fast*3 >= n
}

// room is how many more orders of one script would make these alike.
func room(n, devices, places, fast int) int {
	return max(min(devices*2-n, places*3/2-n, (n-fast*3)/2), 0)
}

// tellFlood rings the merchant's bell once an hour while the wave lasts; its orders ring no bell of
// their own (storefront/checkout.go).
func tellFlood(s *step) error {
	return notify.AddInTx(s.ctx, s.tx, s.tid, notify.KindStoreOrder, "موجة طلبات غير معتادة من أرقام جديدة",
		"الطلبات محفوظة قيد المراجعة، ولم تُرسل لها رسائل تأكيد. راجعها وحدد السليم منها.", "/suspect-orders",
		"flood:"+s.now.UTC().Format("2006010215"))
}
