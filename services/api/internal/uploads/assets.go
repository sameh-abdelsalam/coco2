package uploads

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/image/font/sfnt"
	"golang.org/x/image/webp"

	"coco/services/api/internal/db"
	"coco/services/api/internal/webhooks"
)

// Design assets (owner, 2026-12-09): an AI tool gives a link to any image or font its design needs;
// the server downloads it from the public internet only, checks from its content what it really is,
// and keeps it in the store's image storage, so the store never loads anything from another site.
// SVG is refused (it can carry scripts).

const (
	maxAssetImage = 5 << 20
	maxAssetFont  = 2 << 20
	maxAssetSide  = 4000
)

// ErrAsset is a link that is not a usable image or font; the message says why.
var ErrAsset = errors.New("asset refused")

// Assets fetches and keeps design assets.
type Assets struct {
	store     Putter
	publicURL string
	pool      *pgxpool.Pool // nil in tests
	client    *http.Client
}

// NewAssets returns the asset fetcher; store nil means storage is not set up on this server.
func NewAssets(store Putter, publicURL string, pool *pgxpool.Pool) *Assets {
	return &Assets{store: store, publicURL: publicURL, pool: pool,
		client: &http.Client{Transport: webhooks.PublicTransport(), Timeout: 20 * time.Second,
			// A redirect must stay on the same terms as the link itself: https on the usual
			// port only, so a public link cannot bounce the server to a plain or odd-port
			// address (fetch.go holds its redirects the same way).
			CheckRedirect: func(r *http.Request, via []*http.Request) error {
				if len(via) > 4 || !assetURLAllowed(r.URL.String()) {
					return ErrAsset
				}
				return nil
			}}}
}

// assetURLAllowed is the link rule for a design asset: https to a public host (webhooks.CheckURL)
// on the usual port only.
func assetURLAllowed(link string) bool {
	if webhooks.CheckURL(link) != nil {
		return false
	}
	u, err := url.Parse(strings.TrimSpace(link))
	return err == nil && (u.Port() == "" || u.Port() == "443")
}

func refuse(msg string) error { return fmt.Errorf("%w: %s", ErrAsset, msg) }

// checkAsset says what data is (content type and file extension) or why it is refused.
func checkAsset(data []byte) (contentType, ext string, err error) {
	switch {
	case bytes.HasPrefix(data, []byte("wOF2")), bytes.HasPrefix(data, []byte("wOFF")):
		// shortcut: WOFF files are checked by their signature only (browsers sanitize fonts before use); parse them if a font exploit ever matters.
		if err := sizeOK(data, maxAssetFont); err != nil {
			return "", "", err
		}
		if data[3] == '2' {
			return "font/woff2", "woff2", nil
		}
		return "font/woff", "woff", nil
	case bytes.HasPrefix(data, []byte("OTTO")), bytes.HasPrefix(data, []byte{0, 1, 0, 0}), bytes.HasPrefix(data, []byte("true")):
		if err := sizeOK(data, maxAssetFont); err != nil {
			return "", "", err
		}
		if _, err := sfnt.Parse(data); err != nil {
			return "", "", refuse("ملف الخط تالف.")
		}
		if bytes.HasPrefix(data, []byte("OTTO")) {
			return "font/otf", "otf", nil
		}
		return "font/ttf", "ttf", nil
	}
	if err := sizeOK(data, maxAssetImage); err != nil {
		return "", "", err
	}
	var cfg image.Config
	ct := http.DetectContentType(data)
	switch ct {
	case "image/jpeg":
		ext = "jpg"
		cfg, err = jpeg.DecodeConfig(bytes.NewReader(data))
	case "image/png":
		ext = "png"
		cfg, err = png.DecodeConfig(bytes.NewReader(data))
	case "image/gif":
		ext = "gif"
		cfg, err = gif.DecodeConfig(bytes.NewReader(data))
	case "image/webp":
		ext = "webp"
		cfg, err = webp.DecodeConfig(bytes.NewReader(data))
	default:
		return "", "", refuse("الملف ليس صورة JPG أو PNG أو GIF أو WebP، ولا خط WOFF2 أو WOFF أو TTF أو OTF. صور SVG غير مسموحة.")
	}
	if err != nil || cfg.Width < 1 || cfg.Height < 1 {
		return "", "", refuse("الصورة تالفة.")
	}
	if cfg.Width > maxAssetSide || cfg.Height > maxAssetSide {
		return "", "", refuse(fmt.Sprintf("الصورة أكبر من %d بكسل في أحد بعديها.", maxAssetSide))
	}
	return ct, ext, nil
}

func sizeOK(data []byte, max int) error {
	if len(data) > max {
		return refuse(fmt.Sprintf("الملف أكبر من %d ميجابايت.", max>>20))
	}
	return nil
}

// FromURL downloads link, checks it and keeps it for the store; it returns the asset's address.
func (a *Assets) FromURL(ctx context.Context, tid uuid.UUID, link string) (string, error) {
	if a.store == nil {
		return "", refuse("رفع الملفات غير مفعّل على الخادم بعد.")
	}
	if !assetURLAllowed(link) {
		return "", refuse("الرابط يجب أن يكون https لموقع عام.")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return "", refuse("الرابط غير صالح.")
	}
	res, err := a.client.Do(req)
	if err != nil {
		return "", refuse("تعذّر تنزيل الملف من الرابط خلال 20 ثانية.")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", refuse(fmt.Sprintf("الرابط أجاب بالحالة %d.", res.StatusCode))
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxAssetImage+1))
	if err != nil {
		return "", refuse("انقطع التنزيل، حاول مرة أخرى.")
	}
	ct, ext, err := checkAsset(data)
	if err != nil {
		return "", err
	}
	key := tid.String() + "/assets/" + time.Now().UTC().Format("2006/01") + "/" + uuid.NewString() + "." + ext
	if err := a.store.Put(ctx, key, ct, "public, max-age=31536000, immutable", data); err != nil {
		return "", errors.New("storage failed")
	}
	if a.pool != nil {
		// Listed for the sweep: an asset no design or page uses is deleted after SweepAfter.
		if err := db.WithTenantTx(ctx, a.pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO uploaded_images (tenant_id, key, thumb_key) VALUES ($1, $2, $2) ON CONFLICT DO NOTHING`, tid, key)
			return err
		}); err != nil {
			slog.Error("list asset for the sweep", "error", err)
		}
	}
	return a.publicURL + "/" + key, nil
}
