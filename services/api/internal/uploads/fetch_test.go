package uploads

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestReadRemote(t *testing.T) {
	var pic bytes.Buffer
	if err := png.Encode(&pic, image.NewRGBA(image.Rect(0, 0, 2, 2))); err != nil {
		t.Fatal(err)
	}
	// The test transport answers every host, so the checks on the address and the body are what is tested.
	answers := map[string][]byte{"/a.png": pic.Bytes(), "/page": []byte("<html></html>"), "/big.png": append(pic.Bytes(), make([]byte, maxFetch)...)}
	c := &http.Client{Transport: transport(func(r *http.Request) *http.Response {
		rec := httptest.NewRecorder()
		rec.Header().Set("Content-Type", "image/png")
		if body, ok := answers[r.URL.Path]; ok {
			_, _ = rec.Write(body)
		} else {
			rec.WriteHeader(http.StatusNotFound)
		}
		return rec.Result()
	})}
	if data, kind, err := readRemote(context.Background(), c, "https://old.example/a.png"); err != nil || kind != "image/png" || !bytes.Equal(data, pic.Bytes()) {
		t.Fatalf("picture: %q %v", kind, err)
	}
	for _, bad := range []string{"https://old.example/page", "https://old.example/big.png", "https://old.example/none.png",
		"ftp://old.example/a.png", "file:///etc/passwd", "https://u:p@old.example/a.png", "https://old.example:5432/a.png", "/a.png", ""} {
		if _, _, err := readRemote(context.Background(), c, bad); err == nil {
			t.Errorf("%q was read", bad)
		}
	}
	for body, want := range map[string]string{"\x00\x00\x00\x20ftypavif\x00\x00\x00\x00": "image/avif", "GIF89a\x01\x00\x01\x00": "image/gif",
		"\x00\x00\x00\x20ftypisom\x00\x00\x00\x00": "", "<svg xmlns='http://www.w3.org/2000/svg'/>": "", "ftypavif": "", "": ""} {
		if got := pictureKind([]byte(body)); got != want {
			t.Errorf("%q is %q, want %q", body, got, want)
		}
	}
	// The real client never reaches the server's own network.
	for _, inside := range []string{"http://127.0.0.1/a.png", "http://localhost/a.png", "http://[::1]/a.png", "http://169.254.169.254/latest/meta-data"} {
		if _, _, err := readRemote(context.Background(), fetcher, inside); err == nil {
			t.Errorf("%q was read", inside)
		}
	}
}

type transport func(*http.Request) *http.Response

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r), nil }
