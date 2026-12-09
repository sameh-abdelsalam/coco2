package themes

import (
	"errors"
	"fmt"
	"io"
	"regexp"
	"strconv"
	"strings"

	"github.com/osteele/liquid"
	"github.com/osteele/liquid/render"
)

// A template is written by a merchant or an AI tool and rendered by the shared API on every store
// visit, so its work is bounded before it runs (production review 2026-12-09): every loop runs at
// most maxLoop times, all loops together at most maxIterations, every string a filter or capture
// builds is at most maxString and the whole page at most maxOutput. Without this one line of Liquid
// could hold a CPU for minutes or take gigabytes of memory.
const (
	maxLoop       = 500
	maxIterations = 1_000_000
	maxString     = 64 << 10
	maxOutput     = 4 << 20
)

var (
	loopTag    = regexp.MustCompile(`\{%-?\s*(for|tablerow|endfor|endtablerow)\b([\s\S]*?)-?%\}`)
	limitArg   = regexp.MustCompile(`\blimit\s*:\s*(\S+)`)
	includeTag = regexp.MustCompile(`\{%-?\s*include\b`)
	captureTag = regexp.MustCompile(`(\{%-?\s*)(end)?capture\b`)
	errTooBig  = errors.New("النص الناتج أكبر من المسموح")
)

// bound gives every loop a limit (keeping a smaller literal one) and refuses a template whose loops,
// nested, could run more than maxIterations times in all, or that includes a file (the engine would
// read it from the server's disk).
func bound(src string) (string, error) {
	if includeTag.MatchString(src) {
		return "", fmt.Errorf("%w: الوسم include غير مسموح", ErrInvalid)
	}
	src = captureTag.ReplaceAllString(src, "${1}${2}boundcapture")
	var stack []int
	total := 0
	var bad error
	out := loopTag.ReplaceAllStringFunc(src, func(tag string) string {
		m := loopTag.FindStringSubmatch(tag)
		if strings.HasPrefix(m[1], "end") {
			if len(stack) > 0 {
				stack = stack[:len(stack)-1]
			}
			return tag
		}
		n := maxLoop
		args := m[2]
		limit, pre := strconv.Itoa(n), ""
		if l := limitArg.FindStringSubmatch(args); l != nil {
			if v, err := strconv.Atoi(strings.TrimSuffix(l[1], ",")); err == nil {
				if v >= 0 { // a negative limit means none to the engine: maxLoop stays
					n = min(v, n)
				}
				limit = strconv.Itoa(n)
			} else {
				// A setting (limit: section.limit) stays, held to maxLoop when it runs.
				limit = "boundlimit" + strconv.Itoa(len(stack))
				pre = "{% assign " + limit + " = " + l[1] + " | boundlimit %}"
			}
			args = limitArg.ReplaceAllString(args, "")
		}
		cost := n
		for _, p := range stack {
			cost *= p
		}
		total += cost
		if total > maxIterations && bad == nil {
			bad = fmt.Errorf("%w: الحلقات (for) المتداخلة قد تدور أكثر من %d مرة. كل حلقة تدور %d مرة على الأكثر؛ قلّل التداخل أو استخدم limit", ErrInvalid, maxIterations, maxLoop)
		}
		stack = append(stack, n)
		open, close := "{%", "%}"
		if strings.HasPrefix(tag, "{%-") {
			open = "{%-"
		}
		if strings.HasSuffix(tag, "-%}") {
			close = "-%}"
		}
		return strings.Replace(pre, "{%", open, 1) + open + " " + m[1] + strings.TrimRight(args, " \t\r\n") + " limit: " + limit + " " + close
	})
	return out, bad
}

// capWriter stops a render whose page passes maxOutput.
type capWriter struct {
	w    io.Writer
	left int
	over bool
}

func (c *capWriter) Write(p []byte) (int, error) {
	// The engine panics on a write error, so the rest is dropped and Render reports it after.
	if len(p) > c.left {
		c.over, c.left = true, 0
		return len(p), nil
	}
	c.left -= len(p)
	return c.w.Write(p)
}

func tooBig() error {
	return fmt.Errorf("%w: نص واحد أكبر من %d كيلوبايت", errTooBig, maxString>>10)
}

func capped(s string) (string, error) {
	if len(s) > maxString {
		return "", tooBig()
	}
	return s, nil
}

// limitEngine bounds what could double a value each time: capture (bound renames it to boundcapture,
// since the engine keeps its own) and the string and list filters.
func limitEngine(e *liquid.Engine) {
	e.RegisterBlock("boundcapture", func(ctx render.Context) (string, error) {
		s, err := ctx.InnerString()
		if err != nil {
			return "", err
		}
		if s, err = capped(s); err != nil {
			return "", err
		}
		ctx.Set(strings.TrimSpace(ctx.TagArgs()), s)
		return "", nil
	})
	e.RegisterFilter("boundlimit", func(v int) int { return min(max(v, 0), maxLoop) })
	e.RegisterFilter("append", func(s, x string) (string, error) { return capped(s + x) })
	e.RegisterFilter("prepend", func(s, x string) (string, error) { return capped(x + s) })
	e.RegisterFilter("replace", func(s, old, x string) (string, error) {
		if old == "" {
			return s, nil
		}
		if len(x) <= len(old) {
			return strings.ReplaceAll(s, old, x), nil
		}
		if n := strings.Count(s, old); len(s)+n*(len(x)-len(old)) > maxString {
			return "", tooBig()
		}
		return strings.ReplaceAll(s, old, x), nil
	})
	e.RegisterFilter("replace_first", func(s, old, x string) (string, error) {
		return capped(strings.Replace(s, old, x, 1))
	})
	e.RegisterFilter("join", func(list []any, sep func(string) string) (string, error) {
		s := sep(" ")
		parts := make([]string, len(list))
		size := 0
		for i, v := range list {
			parts[i] = fmt.Sprint(v)
			size += len(parts[i]) + len(s)
			if size > maxString {
				return "", tooBig()
			}
		}
		return strings.Join(parts, s), nil
	})
	e.RegisterFilter("concat", func(a, b []any) ([]any, error) {
		if len(a)+len(b) > maxLoop*10 {
			return nil, fmt.Errorf("%w: القائمة أطول من %d عنصر", errTooBig, maxLoop*10)
		}
		return append(append(make([]any, 0, len(a)+len(b)), a...), b...), nil
	})
}
