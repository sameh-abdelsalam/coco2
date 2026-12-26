package main

import (
	"bytes"
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"math/rand/v2"
	"net"
	"net/http"
	"os"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

// A real day on the platform (-life, owner 2026-12-26): buyers who look, think and order from their
// own address, merchants who work on those orders with the dashboard open, more and more of them
// stage by stage, while tools/loadtest/faults.sh breaks parts of the server. At the end every
// order, piece and pound is compared with what people were told (lifecheck.go).

// stage is so many buyers on the site at once, for so long.
type stage struct {
	people int
	d      time.Duration
}

// parseStages reads "200:2m,500:2m".
func parseStages(s string) ([]stage, error) {
	var out []stage
	for _, part := range strings.Split(s, ",") {
		n, d, ok := strings.Cut(strings.TrimSpace(part), ":")
		people, err := strconv.Atoi(n)
		if !ok || err != nil || people < 1 || people > 20000 {
			return nil, fmt.Errorf("stage %q: want people:duration, like 200:2m", part)
		}
		dur, err := time.ParseDuration(d)
		if err != nil || dur <= 0 {
			return nil, fmt.Errorf("stage %q: bad duration", part)
		}
		out = append(out, stage{people, dur})
	}
	return out, nil
}

// step is one thing a person asked for, as the person saw it: after the page's own second tries.
type step struct {
	at    time.Time
	took  time.Duration
	name  string
	code  int
	tries int
	msg   string
}

// failed: the person saw an error that is the platform's fault. A refusal (sold out, a step already
// done, too many tries) is an answer.
func (s step) failed() bool { return s.code == 0 || s.code >= 500 }

type journal struct {
	mu    sync.Mutex
	steps []step
}

func (j *journal) add(s step) {
	j.mu.Lock()
	j.steps = append(j.steps, s)
	j.mu.Unlock()
}

type life struct {
	base    string
	log     journal
	acks    acks
	phones  atomic.Int64
	streams atomic.Int64
	cuts    atomic.Int64 // live connections that ended while the person was still there
}

// person has an address and connections of their own, as behind nginx in real life: the whole
// 127.0.0.0/8 is this machine.
type person struct {
	l      *life
	rng    *rand.Rand
	c      *http.Client
	header http.Header
	store  bool // the store's page (client.ts of the store), else the dashboard's
}

func (l *life) newPerson(rng *rand.Rand, store bool, header http.Header) *person {
	ip := net.IPv4(127, byte(1+rng.IntN(250)), byte(rng.IntN(256)), byte(1+rng.IntN(254)))
	d := &net.Dialer{LocalAddr: &net.TCPAddr{IP: ip}, Timeout: 10 * time.Second}
	return &person{l: l, rng: rng, store: store, header: header, c: &http.Client{Timeout: 30 * time.Second, Transport: &http.Transport{
		DialContext: d.DialContext, ForceAttemptHTTP2: true, IdleConnTimeout: 60 * time.Second,
		TLSClientConfig: &tls.Config{InsecureSkipVerify: true}, // #nosec G402 -- this machine's own test certificate (loopbackTarget)
	}}}
}

func (p *person) leave() { p.c.CloseIdleConnections() }

// think waits like a person: between lo and hi, false when the test ended meanwhile.
func (p *person) think(ctx context.Context, lo, hi time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(lo + time.Duration(p.rng.Int64N(int64(hi-lo)))):
		return true
	}
}

func (p *person) once(ctx context.Context, method, path string, body any) (int, http.Header, []byte, error) {
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, err := http.NewRequestWithContext(ctx, method, p.l.base+path, rd)
	if err != nil {
		return 0, nil, nil, err
	}
	for k, v := range p.header {
		req.Header[k] = v
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := p.c.Do(req)
	if err != nil {
		return 0, nil, nil, err
	}
	defer func() { _ = res.Body.Close() }()
	b, err := io.ReadAll(res.Body)
	if err != nil {
		return 0, nil, nil, err
	}
	return res.StatusCode, res.Header, b, nil
}

// ask sends one request with the same second tries the real page makes (the store's coco/client.ts,
// the dashboard's lib/api/client.ts), so a failure here is an error on a person's screen.
func (p *person) ask(ctx context.Context, name, method, path string, body any) (int, []byte) {
	start := time.Now()
	s := step{at: start, name: name}
	var b []byte
	for failed := 0; ; {
		s.tries++
		var h http.Header
		var err error
		s.code, h, b, err = p.once(ctx, method, path, body)
		if err != nil {
			s.msg = err.Error()
		}
		busy := s.code == http.StatusServiceUnavailable && h.Get("Retry-After") != ""
		again := busy
		wait := 5 * time.Second
		if p.store {
			wait = min(time.Duration(s.tries)*1500*time.Millisecond, 5*time.Second)
			again = busy || ((method != "POST" || strings.HasSuffix(path, "/checkout")) && (s.code == 0 || (s.code >= 500 && s.code <= 504)))
		}
		if !busy {
			failed++
		}
		if !again || failed == 3 || (busy && time.Since(start) > 3*time.Minute) || ctx.Err() != nil {
			break
		}
		select {
		case <-ctx.Done():
		case <-time.After(wait):
		}
	}
	if ctx.Err() != nil && s.code == 0 {
		return 0, nil // the test ended (or the person closed the page), not a failure
	}
	s.took = time.Since(start)
	if s.code >= 400 {
		s.msg = strings.Join(strings.Fields(string(b[:min(len(b), 120)])), " ")
	}
	p.l.log.add(s)
	return s.code, b
}

// follow keeps the page's live connection open until ctx ends, coming back when it is cut.
func (p *person) follow(ctx context.Context, path string) {
	c := &http.Client{Transport: p.c.Transport}
	for ctx.Err() == nil {
		req, err := http.NewRequestWithContext(ctx, "GET", p.l.base+path, nil)
		if err != nil {
			return
		}
		req.Header = p.header.Clone()
		if res, err := c.Do(req); err == nil {
			if res.StatusCode == http.StatusOK {
				p.l.streams.Add(1)
				_, _ = io.Copy(io.Discard, res.Body)
				p.l.streams.Add(-1)
				if ctx.Err() == nil {
					p.l.cuts.Add(1)
				}
			}
			_ = res.Body.Close()
		}
		select {
		case <-ctx.Done():
		case <-time.After(3 * time.Second):
		}
	}
}

// runLife plays the stages and returns false when something a person must never meet happened.
func runLife(ctx context.Context, base, dbURL string, stores []*store, stages []stage, faultsFile, sentFile string) bool {
	l := &life{base: base}
	l.acks.orders = map[string]ack{}
	before, err := snapshot(ctx, dbURL, stores)
	if err != nil {
		fmt.Println("snapshot:", err)
		return false
	}
	began := time.Now()
	run, stop := context.WithCancel(ctx)
	defer stop()
	var wg sync.WaitGroup
	for _, s := range stores {
		wg.Go(func() { l.merchant(run, s) })
	}
	type mark struct {
		stage
		from, to time.Time
		streams  int64
	}
	var marks []mark
	var people []context.CancelFunc
	for _, st := range stages {
		for len(people) > st.people { // fewer people: the last to come leave
			people[len(people)-1]()
			people = people[:len(people)-1]
		}
		from := time.Now()
		for len(people) < st.people {
			pctx, leave := context.WithCancel(run)
			people = append(people, leave)
			// People arrive over the first quarter of the stage, not all in one instant.
			delay := time.Duration(rand.Int64N(int64(st.d / 4)))
			seed := uint64(len(people))
			wg.Go(func() {
				rng := rand.New(rand.NewPCG(seed, uint64(time.Now().UnixNano())))
				select {
				case <-pctx.Done():
					return
				case <-time.After(delay):
				}
				for pctx.Err() == nil {
					// A campaign: four of ten buyers are in one store.
					s := stores[0]
					if rng.IntN(10) >= 4 {
						s = stores[rng.IntN(len(stores))]
					}
					l.buyer(pctx, rng, s)
				}
			})
		}
		time.Sleep(st.d)
		marks = append(marks, mark{st, from, time.Now(), l.streams.Load()})
		fmt.Printf("%s  %d people: done, %d orders so far\n", time.Now().UTC().Format("15:04:05"), st.people, l.acks.count())
	}
	stop()
	wg.Wait()

	faults := readFaults(faultsFile)
	fmt.Printf("\n%-8s %6s %8s %7s %7s %7s %7s %8s %8s %6s %6s\n", "people", "min", "steps", "a sec", "p50ms", "p95ms", "p99ms", "maxms", "2nd try", "seen", "live")
	for _, m := range marks {
		var took []time.Duration
		again, bad := 0, 0
		for _, s := range l.log.steps {
			if s.at.Before(m.from) || !s.at.Before(m.to) {
				continue
			}
			took = append(took, s.took)
			if s.tries > 1 {
				again++
			}
			if s.failed() {
				bad++
			}
		}
		sort.Slice(took, func(i, j int) bool { return took[i] < took[j] })
		fmt.Printf("%-8d %6.1f %8d %7.0f %7d %7d %7d %8d %8d %6d %6d\n", m.people, m.d.Minutes(), len(took), float64(len(took))/m.to.Sub(m.from).Seconds(),
			at(took, .5), at(took, .95), at(took, .99), at(took, 1), again, bad, m.streams)
	}
	fmt.Println("(seen = errors on a person's screen after the page's own second tries; live = open live connections)")
	l.slowest()
	ok := l.judge(faults)
	if l.acks.count() == 0 {
		fmt.Println("WRONG: no buyer could order")
		ok = false
	}
	twice(sentFile)
	return lifeCheck(ctx, dbURL, before, &l.acks, began) && ok
}

func at(d []time.Duration, p float64) int64 {
	if len(d) == 0 {
		return 0
	}
	return d[min(len(d)-1, int(float64(len(d))*p))].Milliseconds()
}

// slowest prints each kind of step, the slowest first.
func (l *life) slowest() {
	by := map[string][]time.Duration{}
	for _, s := range l.log.steps {
		by[s.name] = append(by[s.name], s.took)
	}
	names := make([]string, 0, len(by))
	for n, d := range by {
		sort.Slice(d, func(i, j int) bool { return d[i] < d[j] })
		names = append(names, n)
	}
	sort.Slice(names, func(i, j int) bool { return at(by[names[i]], .95) > at(by[names[j]], .95) })
	fmt.Printf("\n%-28s %8s %7s %7s %8s\n", "step", "count", "p50ms", "p95ms", "maxms")
	for _, n := range names {
		fmt.Printf("%-28s %8d %7d %7d %8d\n", n, len(by[n]), at(by[n], .5), at(by[n], .95), at(by[n], 1))
	}
}

// fault is one thing faults.sh broke, from the moment it did to the moment it put it back.
type fault struct {
	name     string
	from, to time.Time
}

// readFaults reads lines of "<unix seconds> start|end <name>".
func readFaults(path string) []fault {
	if path == "" {
		return nil
	}
	b, err := os.ReadFile(path) // #nosec G304 -- the tester's own file
	if err != nil {
		return nil
	}
	var out []fault
	for _, line := range strings.Split(strings.TrimSpace(string(b)), "\n") {
		f := strings.SplitN(line, " ", 3)
		if len(f) != 3 {
			continue
		}
		sec, _ := strconv.ParseInt(f[0], 10, 64)
		t := time.Unix(sec, 0)
		if f[1] == "start" {
			out = append(out, fault{name: f[2], from: t, to: t})
		} else if len(out) > 0 {
			out[len(out)-1].to = t.Add(time.Second)
		}
	}
	return out
}

// recovery is how long after the broken part is back people may still see an error.
const recovery = 20 * time.Second

// judge says what people saw during each fault and refuses any error outside one.
func (l *life) judge(faults []fault) bool {
	outside := 0
	count, refused := map[string]int{}, map[string]int{}
	seen := make([]int, len(faults))
	last := make([]time.Time, len(faults))
	kinds := map[string]int{}
	for _, s := range l.log.steps {
		count[s.name]++
		if s.code >= 400 && s.code < 500 {
			refused[s.name]++
		}
		if !s.failed() {
			continue
		}
		end := s.at.Add(s.took)
		in := -1
		for i, f := range faults {
			if !end.Before(f.from) && !s.at.After(f.to.Add(recovery)) {
				in = i
			}
		}
		where := "OUTSIDE ANY FAULT"
		if in >= 0 {
			where = faults[in].name
			seen[in]++
			if end.After(last[in]) {
				last[in] = end
			}
		} else {
			outside++
		}
		kinds[fmt.Sprintf("%s | %s | %d %s", where, s.name, s.code, s.msg)]++
	}
	if len(faults) > 0 {
		fmt.Printf("\n%-34s %8s %10s %14s\n", "fault", "broken s", "seen", "back after s")
		for i, f := range faults {
			back := 0.0
			if last[i].After(f.to) {
				back = last[i].Sub(f.to).Seconds()
			}
			fmt.Printf("%-34s %8.0f %10d %14.1f\n", f.name, f.to.Sub(f.from).Seconds(), seen[i], back)
		}
	}
	lines := make([]string, 0, len(kinds))
	for k := range kinds {
		lines = append(lines, k)
	}
	sort.Slice(lines, func(i, j int) bool { return kinds[lines[i]] > kinds[lines[j]] })
	for _, k := range lines[:min(len(lines), 40)] {
		fmt.Printf("%6d x %s\n", kinds[k], k)
	}
	fmt.Printf("\nlive connections cut and opened again: %d\nerrors people saw outside any fault: %d\n", l.cuts.Load(), outside)
	// A step refused nearly every time tests nothing.
	works := true
	for name, n := range refused {
		if n >= 20 && n*10 > count[name]*9 {
			fmt.Printf("WRONG: %q was refused %d times of %d\n", name, n, count[name])
			works = false
		}
	}
	return outside == 0 && works
}
