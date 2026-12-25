package captcha

import (
	"context"
	"encoding/base64"
	"errors"
	"image/color"
	"image/png"
	"os"
	"strconv"
	"strings"
	"testing"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"
)

// Every shape's hole sits exactly where the server says, in both looks.
func TestPictureHoleIsAtTheGap(t *testing.T) {
	for shape := range shapes {
		for _, bright := range []bool{false, true} {
			d, err := render(shape, bright)
			if err != nil {
				t.Fatal(err)
			}
			raw, _ := base64.StdEncoding.DecodeString(strings.TrimPrefix(d.picture, "data:image/png;base64,"))
			img, err := png.Decode(strings.NewReader(string(raw)))
			if err != nil {
				t.Fatal(err)
			}
			want := dark.hole
			if bright {
				want = light.hole
			}
			if got := color.RGBAModel.Convert(img.At((d.gap+box/2)*scale, (d.top+box/2)*scale)); got != want {
				t.Errorf("shape %d bright %v: middle of the hole is %v", shape, bright, got)
			}
			if d.gap < gapFrom || d.gap > gapTo {
				t.Errorf("gap %d", d.gap)
			}
		}
	}
}

func work(id string) string {
	for i := 0; ; i++ {
		if n := strconv.Itoa(i); worked(id, n) {
			return n
		}
	}
}

func TestCheck(t *testing.T) {
	u := os.Getenv("TEST_REDIS_URL")
	if u == "" {
		t.Skip("TEST_REDIS_URL is not set: skipping a test that needs Redis")
	}
	opts, err := redis.ParseURL(u)
	if err != nil {
		t.Fatal(err)
	}
	rdb := redis.NewClient(opts)
	defer func() { _ = rdb.Close() }()
	ctx, c, cart := context.Background(), New(rdb), "t:"+uuid.NewString()
	picture := func() (Puzzle, int, string) {
		t.Helper()
		p, err := c.Picture(ctx, cart, false)
		if err != nil {
			t.Fatal(err)
		}
		gap, err := rdb.HGet(ctx, "captcha:"+p.ID, "gap").Int()
		if err != nil {
			t.Fatal(err)
		}
		return p, gap, work(p.ID)
	}

	p, gap, nonce := picture()
	for want := tries - 1; want >= 0; want-- {
		if a, err := c.Check(ctx, cart, p.ID, gap+near+1, nonce); err != nil || a.Passed || a.Left != want {
			t.Fatalf("wrong place: %+v %v", a, err)
		}
	}
	if _, err := c.Check(ctx, cart, p.ID, gap, nonce); !errors.Is(err, ErrGone) {
		t.Fatalf("a picture past its tries: %v", err)
	}

	p, gap, nonce = picture()
	if _, err := c.Check(ctx, "t:other", p.ID, gap, nonce); !errors.Is(err, ErrGone) {
		t.Fatalf("another cart's answer: %v", err)
	}
	if _, err := c.Check(ctx, cart, p.ID, gap, "x"); !errors.Is(err, ErrGone) {
		t.Fatalf("no calculation: %v", err)
	}
	if ok, _ := c.Passed(ctx, cart); ok {
		t.Fatal("passed before the right answer")
	}
	if a, err := c.Check(ctx, cart, p.ID, gap-near, nonce); err != nil || !a.Passed {
		t.Fatalf("right place: %+v %v", a, err)
	}
	if ok, _ := c.Passed(ctx, cart); !ok {
		t.Fatal("the right answer must pass the cart")
	}
	if _, err := c.Check(ctx, cart, p.ID, gap, nonce); !errors.Is(err, ErrGone) {
		t.Fatalf("used twice: %v", err)
	}
	for range pictures - 2 { // two were made above
		picture()
	}
	if _, err := c.Picture(ctx, cart, false); !errors.Is(err, ErrEnough) {
		t.Fatalf("pictures without end: %v", err)
	}
}
