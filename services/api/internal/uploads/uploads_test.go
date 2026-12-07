package uploads

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// A 1x1 lossless WebP image.
var tinyWebP, _ = base64.StdEncoding.DecodeString("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==")

type memStore map[string][]byte

func (m memStore) Put(_ context.Context, key, contentType, _ string, body []byte) error {
	if contentType != "image/webp" && contentType != "image/jpeg" {
		panic("wrong type")
	}
	m[key] = body
	return nil
}

func post(t *testing.T, h http.Handler, files map[string][]byte) *httptest.ResponseRecorder {
	t.Helper()
	var buf bytes.Buffer
	mw := multipart.NewWriter(&buf)
	for name, data := range files {
		fw, _ := mw.CreateFormFile(name, name+".webp")
		fw.Write(data)
	}
	mw.Close()
	req := httptest.NewRequest(http.MethodPost, "/uploads/images", &buf)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestUploadImage(t *testing.T) {
	store := memStore{}
	h := http.HandlerFunc(NewHandler(store, "https://img.example", nil).image)

	rec := post(t, h, map[string][]byte{"large": tinyWebP, "small": tinyWebP})
	if rec.Code != http.StatusCreated {
		t.Fatalf("upload: %d %s", rec.Code, rec.Body.String())
	}
	var img Image
	_ = json.Unmarshal(rec.Body.Bytes(), &img)
	if !strings.HasPrefix(img.URL, "https://img.example/") || !strings.HasSuffix(img.URL, "-l.webp") || !strings.HasSuffix(img.ThumbURL, "-s.webp") || len(store) != 2 {
		t.Fatalf("answer: %+v, stored %d", img, len(store))
	}

	// Not a WebP image (a renamed text file) and a missing size are refused, nothing stored.
	before := len(store)
	if rec := post(t, h, map[string][]byte{"large": []byte("not an image"), "small": tinyWebP}); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("fake image: %d", rec.Code)
	}
	if rec := post(t, h, map[string][]byte{"large": tinyWebP}); rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("missing small: %d", rec.Code)
	}
	if len(store) != before {
		t.Fatal("a refused upload stored files")
	}

	off := http.HandlerFunc(NewHandler(nil, "", nil).image)
	if rec := post(t, off, map[string][]byte{"large": tinyWebP, "small": tinyWebP}); rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("not set up: %d", rec.Code)
	}
}
