package themes

import (
	"regexp"
	"strings"
)

var liquidTag = regexp.MustCompile(`\{%-?\s*liquid\b([\s\S]*?)-?%\}`)

// expandLiquid turns Shopify's {% liquid %} block (one tag per line, which the engine does not
// know) into the same tags written one by one, so its meaning stays exactly the same.
func expandLiquid(src string) string {
	if !strings.Contains(src, "liquid") {
		return src
	}
	return liquidTag.ReplaceAllStringFunc(src, func(block string) string {
		body := liquidTag.FindStringSubmatch(block)[1]
		var b strings.Builder
		for _, line := range strings.Split(body, "\n") {
			line = strings.TrimSpace(line)
			switch {
			case line == "" || strings.HasPrefix(line, "#"):
			case strings.HasPrefix(line, "echo "):
				b.WriteString("{{ " + strings.TrimSpace(line[5:]) + " }}")
			default:
				b.WriteString("{% " + line + " %}")
			}
		}
		return b.String()
	})
}
