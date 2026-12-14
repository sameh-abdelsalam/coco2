package uploads

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/png"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"golang.org/x/image/font/gofont/goregular"
)

type keyStore struct{ keys []string }

func (m *keyStore) Put(_ context.Context, key, _, _ string, _ []byte) error {
	m.keys = append(m.keys, key)
	return nil
}

func TestCheckAsset(t *testing.T) {
	var pngBuf bytes.Buffer
	_ = png.Encode(&pngBuf, image.NewRGBA(image.Rect(0, 0, 4, 4)))
	cases := []struct {
		name string
		data []byte
		ext  string // "" means refused
	}{
		{"png", pngBuf.Bytes(), "png"},
		{"ttf", goregular.TTF, "ttf"},
		{"woff2", append([]byte("wOF2"), make([]byte, 40)...), "woff2"},
		{"broken ttf", append([]byte{0, 1, 0, 0}, make([]byte, 40)...), ""},
		{"svg", []byte(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`), ""},
		{"html", []byte("<html><body>x</body></html>"), ""},
		{"big font", append([]byte("wOF2"), make([]byte, maxAssetFont)...), ""},
	}
	for _, c := range cases {
		_, ext, err := checkAsset(c.data)
		if ext != c.ext || (c.ext == "") != (err != nil) {
			t.Errorf("%s: ext %q err %v", c.name, ext, err)
		}
		if err != nil && !errors.Is(err, ErrAsset) {
			t.Errorf("%s: refusal must say why: %v", c.name, err)
		}
	}
}

func TestFromURLRefusesPrivateAndPlainLinks(t *testing.T) {
	store := &keyStore{}
	a := NewAssets(store, "https://img.example", nil)
	for _, link := range []string{"http://example.com/a.png", "https://localhost/a.png", "https://127.0.0.1/a.png", "https://10.0.0.1/a.png", "file:///etc/passwd", "https://example.com:8443/a.png"} {
		if _, err := a.FromURL(context.Background(), uuid.New(), link); !errors.Is(err, ErrAsset) {
			t.Errorf("%s accepted: %v", link, err)
		}
	}
	if len(store.keys) != 0 {
		t.Fatal("a refused link was stored")
	}
	if _, err := NewAssets(nil, "", nil).FromURL(context.Background(), uuid.New(), "https://example.com/a.png"); !errors.Is(err, ErrAsset) {
		t.Fatal("no storage must refuse clearly")
	}
	// A redirect keeps the link's terms: no plain http, no odd port, no private host.
	via := []*http.Request{{}}
	for _, link := range []string{"http://example.com/a.png", "https://example.com:8443/a.png", "https://127.0.0.1/a.png"} {
		req, _ := http.NewRequest(http.MethodGet, link, nil)
		if err := a.client.CheckRedirect(req, via); err == nil {
			t.Errorf("redirect to %s accepted", link)
		}
	}
	req, _ := http.NewRequest(http.MethodGet, "https://cdn.example.com/a.png", nil)
	if err := a.client.CheckRedirect(req, via); err != nil {
		t.Errorf("ordinary redirect refused: %v", err)
	}
}
