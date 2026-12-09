package themes

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"github.com/osteele/liquid"
)

var (
	engineOnce sync.Once
	engine     *liquid.Engine
)

func money(v any) string {
	f, _ := strconv.ParseFloat(fmt.Sprint(v), 64)
	whole := strconv.FormatFloat(math.Round(f*100)/100, 'f', -1, 64)
	intPart, frac, _ := strings.Cut(whole, ".")
	neg := strings.HasPrefix(intPart, "-")
	intPart = strings.TrimPrefix(intPart, "-")
	var b strings.Builder
	for i, r := range intPart {
		if i > 0 && (len(intPart)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(r)
	}
	out := b.String()
	if frac != "" {
		out += "." + frac
	}
	if neg {
		out = "-" + out
	}
	return out + " ج.م"
}

func getEngine() *liquid.Engine {
	engineOnce.Do(func() {
		engine = liquid.NewEngine()
		engine.RegisterFilter("money", money)
		engine.RegisterFilter("imgs", func(v any) any { return v })
		// where: the items whose field equals the value (or is truthy when no value is given).
		engine.RegisterFilter("where", func(list []any, key string, value any) []any {
			out := []any{}
			for _, it := range list {
				m, ok := it.(map[string]any)
				if !ok {
					continue
				}
				v, has := m[key]
				if value == nil {
					if has && v != nil && v != false && v != "" {
						out = append(out, it)
					}
				} else if fmt.Sprint(v) == fmt.Sprint(value) {
					out = append(out, it)
				}
			}
			return out
		})
		limitEngine(engine)
	})
	return engine
}

// MaxTemplate is the largest template accepted.
const MaxTemplate = 200 << 10

// Trust says who wrote a template: CoCo Orders' own vetted themes may keep their inline handlers;
// merchants and AI tools may not.
type Trust int

const (
	Untrusted Trust = iota
	Trusted
)

var (
	scriptTag  = regexp.MustCompile(`(?i)<\s*(script|iframe|object|embed|base|meta)\b`)
	inlineOn   = regexp.MustCompile(`(?i)\son[a-z]+\s*=`)
	jsURL      = regexp.MustCompile(`(?i)(javascript|vbscript)\s*:`)
	dataHTML   = regexp.MustCompile(`(?i)data\s*:\s*text/html`)
	ErrInvalid = errors.New("invalid template")
)

// Check refuses a template that is too big, carries scripts (for untrusted authors) or does not
// parse. The message says exactly what to fix, so an AI tool can correct it on its own.
func Check(source string, trust Trust) error {
	if len(source) > MaxTemplate {
		return fmt.Errorf("%w: القالب أكبر من 200 كيلوبايت", ErrInvalid)
	}
	if trust == Untrusted {
		switch {
		case scriptTag.MatchString(source):
			return fmt.Errorf("%w: الوسوم script وiframe وobject وembed وbase وmeta غير مسموحة. استخدم data-coco-* للتفاعل", ErrInvalid)
		case inlineOn.MatchString(source):
			return fmt.Errorf("%w: السمات on...= (مثل onclick) غير مسموحة. استخدم data-coco-* للتفاعل", ErrInvalid)
		case jsURL.MatchString(source) || dataHTML.MatchString(source):
			return fmt.Errorf("%w: روابط javascript: وdata:text/html غير مسموحة", ErrInvalid)
		}
	}
	src, err := bound(expandLiquid(source))
	if err != nil {
		return err
	}
	if _, err := getEngine().ParseString(src); err != nil {
		return fmt.Errorf("%w: خطأ في صياغة Liquid: %s", ErrInvalid, err.Error())
	}
	return nil
}

// Render renders one template with the page's bindings and the section's own settings.
func Render(source string, b map[string]any, section map[string]any) (string, error) {
	src, err := bound(expandLiquid(source))
	if err != nil {
		return "", err
	}
	tpl, perr := getEngine().ParseString(src)
	if perr != nil {
		return "", fmt.Errorf("%w: %s", ErrInvalid, perr.Error())
	}
	local := make(map[string]any, len(b)+1)
	for k, v := range b {
		local[k] = v
	}
	if section != nil {
		local["section"] = section
	}
	var out strings.Builder
	cw := &capWriter{w: &out, left: maxOutput}
	if rerr := tpl.FRender(cw, local); rerr != nil {
		return "", rerr
	}
	if cw.over {
		return "", fmt.Errorf("%w: الصفحة أكبر من %d ميجابايت", errTooBig, maxOutput>>20)
	}
	return out.String(), nil
}
