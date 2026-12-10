package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"sort"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// Live phase (PLAN_realtime C2): dashboards hold streams while customers order; each order's
// event is timed from the moment its checkout answered to the moment a stream of its store got it.

// placed holds when each order's checkout answered, by store and order number (numbers repeat across stores).
var placed sync.Map

// notePlaced records a checkout answer body (`{orderNumber}` or `{data: {orderNumber}}`).
func notePlaced(storeID string, b []byte) {
	var r struct {
		OrderNumber string `json:"orderNumber"`
		Data        struct {
			OrderNumber string `json:"orderNumber"`
		} `json:"data"`
	}
	if json.Unmarshal(b, &r) == nil {
		if n := r.OrderNumber + r.Data.OrderNumber; n != "" {
			placed.Store(storeID+" "+n, time.Now())
		}
	}
}

type liveStats struct {
	mu      sync.Mutex
	delays  []time.Duration
	opened  atomic.Int64
	refused atomic.Int64
	cut     atomic.Int64
}

// openStreams opens n streams spread over the stores (at most perUser on each store's owner) and
// reads them until ctx ends.
func openStreams(ctx context.Context, base string, stores []*store, n, perUser int) *liveStats {
	st := &liveStats{}
	c := &http.Client{Transport: &http.Transport{MaxIdleConnsPerHost: n + 10}}
	for i := 0; i < n && i < len(stores)*perUser; i++ {
		s := stores[i%len(stores)]
		go func() {
			req, _ := http.NewRequestWithContext(ctx, "GET", base+"/events", nil)
			req.Header.Set("Authorization", "Bearer "+s.token)
			res, err := c.Do(req)
			if err != nil || res.StatusCode != http.StatusOK {
				st.refused.Add(1)
				if res != nil {
					res.Body.Close()
				}
				return
			}
			defer res.Body.Close()
			st.opened.Add(1)
			sc := bufio.NewScanner(res.Body)
			sc.Buffer(make([]byte, 64*1024), 1024*1024)
			for sc.Scan() {
				line := sc.Text()
				if !strings.HasPrefix(line, "data: ") || !strings.Contains(line, `"order.created"`) {
					continue
				}
				var ev struct {
					Data struct {
						OrderNumber string `json:"orderNumber"`
					} `json:"data"`
				}
				if json.Unmarshal([]byte(line[6:]), &ev) != nil {
					continue
				}
				if at, ok := placed.Load(s.id + " " + ev.Data.OrderNumber); ok {
					st.mu.Lock()
					st.delays = append(st.delays, time.Since(at.(time.Time)))
					st.mu.Unlock()
				}
			}
			if ctx.Err() == nil {
				st.cut.Add(1) // the server closed it during the run
			}
		}()
	}
	return st
}

func (st *liveStats) report() {
	st.mu.Lock()
	defer st.mu.Unlock()
	orders := 0
	placed.Range(func(any, any) bool { orders++; return true })
	fmt.Printf("\nlive: streams open %d, refused %d, cut during the run %d; orders placed %d, deliveries timed %d\n",
		st.opened.Load(), st.refused.Load(), st.cut.Load(), orders, len(st.delays))
	if len(st.delays) == 0 {
		return
	}
	sort.Slice(st.delays, func(i, j int) bool { return st.delays[i] < st.delays[j] })
	at := func(p float64) float64 {
		return float64(st.delays[int(p*float64(len(st.delays)-1))].Microseconds()) / 1000
	}
	fmt.Printf("live delivery (checkout answered -> event on a stream): p50 %.0f ms, p95 %.0f ms, p99 %.0f ms, max %.0f ms\n",
		at(0.5), at(0.95), at(0.99), at(1))
}
