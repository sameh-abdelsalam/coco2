package themes

import (
	"strings"
	"testing"
)

func TestCSSProblem(t *testing.T) {
	AllowCSSHosts("cocoorders.com", "https://pub-x.r2.dev")
	ok := []string{
		"body{background:#000;color:gold} header nav a:hover{transform:scale(1.1)}",
		".hero{background:url(https://pub-x.r2.dev/a.jpg)}",
		`.x{background-image:url("/store/a.png")}`,
		".y{background:url(data:image/png;base64,AAAA)}",
		"@font-face{font-family:A;src:url(https://cocoorders.com/f.woff2)}",
		"@media (max-width:600px){.z{display:none}}",
		".i{background-image:image-set(url(/a.png) 1x, url('/b.png') 2x)}",
	}
	for _, c := range ok {
		if p := cssProblem(c); p != "" {
			t.Errorf("refused %q: %s", c, p)
		}
	}
	bad := []string{
		"input[value^=a]{background:url(https://evil.example/a)}", // reads what a customer types
		"@import 'https://evil.example/x.css';",
		".a{background:url(//evil.example/x)}",
		".a{background:url(http://pub-x.r2.dev/a.jpg)}",
		`.a{background:\75 rl(https://evil.example)}`,
		`.a{background:u\rl(https://evil.example)}`,
		`.a{background:u\
rl(https://evil.example)}`,
		".a{width:expression(alert(1))}",
		"</style><script>alert(1)</script>",
		".a{background:url(data:text/html,x)}",
		".a{background:url('https://evil.example/x)}",
		`.a{background-image:image-set("https://evil.example/a" 1x)}`,
		`.a{background-image:-webkit-image-set(url(/a.png) 1x, "https://evil.example/b" 2x)}`,
		`@font-face{font-family:A;src:src("https://evil.example/f.woff2")}`,
	}
	for _, c := range bad {
		if cssProblem(c) == "" {
			t.Errorf("accepted %q", c)
		}
	}
}

func TestCleanDropsOutsideImages(t *testing.T) {
	AllowCSSHosts("pub-x.r2.dev")
	out := Clean(`<img src="https://evil.example/p.gif"><img src="https://pub-x.r2.dev/a.jpg" alt="a"><a href="https://instagram.com/x">ig</a><div style="background:url(https://evil.example/x)">d</div>`)
	if strings.Contains(out, "evil.example") || !strings.Contains(out, "pub-x.r2.dev/a.jpg") || !strings.Contains(out, "instagram.com") {
		t.Fatalf("clean: %s", out)
	}
}
