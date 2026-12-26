package themes

import (
	"fmt"
	"math"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"

	xhtml "golang.org/x/net/html"
)

// Advice is what is wrong in a theme that renders: publishing stays allowed, but the AI tool reads
// it after every save and fixes it before the merchant looks. Every line comes from the store's own
// pages, never a matter of taste.

// maxAdvice keeps the answer short: the AI fixes these, saves again and gets the rest.
const maxAdvice = 20

var (
	droppedTag  = regexp.MustCompile(`(?i)<(form|input|textarea|select|iframe|video|audio|style|link|object|embed)[\s>/]`)
	cssComment  = regexp.MustCompile(`(?s)/\*.*?\*/`)
	formVar     = regexp.MustCompile(`(--coco-[a-z0-9-]+)\s*:\s*([^;}]+)`)
	fixedWidth  = regexp.MustCompile(`(?:^|[;{\s])(?:min-)?width\s*:\s*(\d+)px`)
	hexColor    = regexp.MustCompile(`^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$`)
	storeRoutes = map[string]bool{"": true, "products": true, "categories": true, "search": true, "cart": true, "checkout": true, "track": true}
)

// phoneWidth is the narrowest phone a design must fit.
const phoneWidth = 360

// formDefaults are the order form's own colors (apps/storefront/src/index.css), dark.
var formDefaults = map[string]string{"--coco-text": "#fff", "--coco-muted": "#a3a3a3", "--coco-accent": "#d8f946", "--coco-accent-ink": "#000",
	"--coco-surface": "#18181a", "--coco-surface-2": "#121214", "--coco-danger": "#ff6467", "--coco-warn": "#ffd230"}

// formPairs are the texts of the order form over what they sit on.
var formPairs = [][2]string{{"--coco-text", "--coco-surface"}, {"--coco-text", "--coco-surface-2"}, {"--coco-muted", "--coco-surface"}, {"--coco-accent-ink", "--coco-accent"},
	{"--coco-accent", "--coco-surface"}, {"--coco-accent", "--coco-surface-2"},
	{"--coco-danger", "--coco-surface"}, {"--coco-warn", "--coco-surface"}}

// Advise reads d and its rendered pages (page name to the HTML customers get). storeURL is the
// store's address and own its own pages by name: true when customers can open the page now.
func Advise(d Design, pages map[string]string, storeURL string, own map[string]bool) []string {
	out := []string{}
	seen := map[string]int{} // a mistake to its place in out
	add := func(format string, a ...any) {
		s := fmt.Sprintf(format, a...)
		where, what, _ := strings.Cut(s, ": ")
		at, ok := seen[what]
		if !ok {
			seen[what] = len(out)
			out = append(out, s)
			return
		}
		// The same mistake on several pages (a link in the footer) is one line that names them all.
		if pages, _, _ := strings.Cut(out[at], ": "); !strings.Contains(", "+pages+",", ", "+where+",") {
			out[at] = pages + ", " + where + ": " + what
		}
	}
	for _, page := range FullPages {
		src := d.Sections[page]
		for _, m := range droppedTag.FindAllStringSubmatch(src, -1) {
			add("%s: الوسم <%s> يُحذف قبل أن يصل للزبون. استخدم عناصر المنصة (data-coco-search، data-coco-newsletter) أو ضع التنسيق في style.", page, strings.ToLower(m[1]))
		}
		if (page == "category" || page == "products" || page == "search") && src != "" && !strings.Contains(src, "pagination") {
			add("%s: لا توجد روابط صفحات، فلا يصل الزبون لما بعد أول 24 منتجًا. ضع pagination.prev_url وpagination.next_url.", page)
		}
	}
	for _, page := range StorePages {
		if src, ok := pages[page]; ok {
			adviseHTML(page, src, storeURL, own, add)
		}
	}
	adviseCSS(d.Style, add)
	if len(out) > maxAdvice {
		out = out[:maxAdvice]
	}
	return out
}

func adviseHTML(page, src, storeURL string, own map[string]bool, add func(string, ...any)) {
	ids, anchors, h1 := map[string]bool{}, []string{}, 0
	z := xhtml.NewTokenizer(strings.NewReader(src))
	for {
		tt := z.Next()
		if tt == xhtml.ErrorToken {
			break
		}
		if tt != xhtml.StartTagToken && tt != xhtml.SelfClosingTagToken {
			continue
		}
		t := z.Token()
		at, action := map[string]string{}, false
		for _, a := range t.Attr {
			at[a.Key] = strings.TrimSpace(a.Val)
			action = action || strings.HasPrefix(a.Key, "data-coco-")
		}
		if at["id"] != "" {
			ids[at["id"]] = true
		}
		switch t.Data {
		case "h1":
			h1++
		case "img":
			if at["src"] == "" {
				add("%s: صورة بلا عنوان (src). الصور من خارج المتجر تُحذف: ارفعها بـ upload_asset، واحمِ الصورة الفارغة بـ {%% if %%}.", page)
			}
			if _, ok := at["alt"]; !ok {
				add("%s: صورة بلا وصف (alt).", page)
			}
		case "a":
			href, ok := at["href"]
			switch {
			case action || (!ok && at["id"] != ""): // the platform runs it, or it is only a place to jump to
			case !ok || href == "" || href == "#":
				add("%s: رابط لا يفتح شيئًا (href فارغ أو #).", page)
			case strings.HasPrefix(href, "#"):
				name := href[1:]
				if plain, err := url.PathUnescape(name); err == nil {
					name = plain // the cleaner writes Arabic names percent-encoded
				}
				anchors = append(anchors, name)
			default:
				ok, slug := storeLink(href, storeURL)
				published, exists := own[slug]
				if ok || published {
					continue
				}
				if exists {
					add("%s: الرابط %s لصفحة غير منشورة، فلا يفتحها الزبون. انشرها بـ publish_page عند موافقة التاجر على النشر.", page, href)
					continue
				}
				add("%s: الرابط %s لا يفتح صفحة في المتجر. استخدم links وurl الخاص بالمنتج أو القسم، أو أنشئ الصفحة بـ save_page.", page, href)
			}
		}
	}
	for _, a := range anchors {
		if !ids[a] {
			add("%s: الرابط #%s لا يوجد له عنصر بهذا id في الصفحة.", page, a)
		}
	}
	if h1 != 1 && (page == "home" || page == "product" || page == "category") {
		add("%s: في الصفحة %d من عناوين h1، والصحيح عنوان واحد يقول ما الصفحة.", page, h1)
	}
}

// storeLink says whether href opens something: an outside address, or one of the platform's store
// pages. When it does not, slug is the own page it would open, if any.
func storeLink(href, storeURL string) (ok bool, slug string) {
	u, err := url.Parse(href)
	if err != nil {
		return false, ""
	}
	if u.IsAbs() || u.Host != "" {
		base, err := url.Parse(storeURL)
		if err != nil || base.Host == "" || !strings.EqualFold(u.Host, base.Host) {
			return true, ""
		}
		u.Path = strings.TrimPrefix(u.Path, strings.TrimSuffix(base.Path, "/"))
	} else if u.Path != "" && !strings.HasPrefix(u.Path, "/") {
		return false, "" // relative to the open page: right on one page, wrong on the next
	}
	first, rest, _ := strings.Cut(strings.Trim(u.Path, "/"), "/")
	if first == "category" || first == "product" {
		return rest != "", ""
	}
	if rest != "" {
		return false, ""
	}
	return storeRoutes[first], first
}

func adviseCSS(css string, add func(string, ...any)) {
	css = outsideAtRules(cssComment.ReplaceAllString(css, ""))
	vars := map[string]string{}
	for _, m := range formVar.FindAllStringSubmatch(css, -1) {
		vars[m[1]] = strings.TrimSpace(m[2]) // the last one wins, as in the browser
	}
	missing := []string{}
	for _, f := range formStyle {
		if _, ok := vars[f.Name]; !ok {
			missing = append(missing, f.Name)
		}
	}
	if len(missing) > 0 {
		sort.Strings(missing)
		add("style: فورم الطلب والسلة يستخدمان الألوان الداكنة الافتراضية لأن هذه المتغيرات غير محددة: %s. حدّدها على :root.", strings.Join(missing, ", "))
	}
	value := func(name string) string {
		if v, ok := vars[name]; ok {
			return v
		}
		return formDefaults[name]
	}
	for _, p := range formPairs {
		// A color written as var() or a function is not measured: no advice rather than a wrong one.
		if c, ok := contrast(value(p[0]), value(p[1])); ok && c < 4.5 {
			add("style: %s فوق %s صعب القراءة في فورم الطلب (التباين %.1f والمطلوب 4.5).", p[0], p[1], c)
		}
	}
	for _, m := range fixedWidth.FindAllStringSubmatch(css, -1) {
		if n, _ := strconv.Atoi(m[1]); n > phoneWidth {
			add("style: عرض ثابت %dpx أكبر من شاشة الهاتف. استخدم max-width أو ضعه داخل @media (min-width).", n)
		}
	}
}

// outsideAtRules is css without its @media, @supports and @keyframes blocks: what applies on a phone.
func outsideAtRules(css string) string {
	var b strings.Builder
	for i := 0; i < len(css); i++ {
		if css[i] != '@' {
			b.WriteByte(css[i])
			continue
		}
		depth := 0
		for ; i < len(css); i++ {
			if css[i] == '{' {
				depth++
			} else if css[i] == '}' {
				if depth--; depth <= 0 {
					break
				}
			} else if css[i] == ';' && depth == 0 {
				break
			}
		}
	}
	return b.String()
}

// contrast is the WCAG contrast of two hex colors; ok is false when one is not a hex color.
func contrast(a, b string) (float64, bool) {
	la, ok1 := luminance(a)
	lb, ok2 := luminance(b)
	if !ok1 || !ok2 {
		return 0, false
	}
	return (math.Max(la, lb) + 0.05) / (math.Min(la, lb) + 0.05), true
}

func luminance(hex string) (float64, bool) {
	m := hexColor.FindStringSubmatch(hex)
	if m == nil {
		return 0, false
	}
	h := m[1]
	if len(h) == 3 {
		h = string([]byte{h[0], h[0], h[1], h[1], h[2], h[2]})
	}
	v, _ := strconv.ParseUint(h, 16, 32)
	line := func(c uint64) float64 {
		f := float64(c&0xff) / 255
		if f <= 0.04045 {
			return f / 12.92
		}
		return math.Pow((f+0.055)/1.055, 2.4)
	}
	return 0.2126*line(v>>16) + 0.7152*line(v>>8) + 0.0722*line(v), true
}
