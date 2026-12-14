// Package uploads stores product and category images in object storage (storefront plan S1b).
// The dashboard resizes and converts every picked image in the browser to WebP (JPEG where the
// browser cannot make WebP), in a large size for product pages and a small one for lists, so the
// server only checks and stores them: no image processing on the API servers. Files are kept
// under a random name, so they are cached for a year; the database keeps only the address. Every
// upload is listed in uploaded_images; one no record ever used is deleted by Sweep (sweep.go).
package uploads

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	"io"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/image/webp"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/httpx"
)

// Limits for each size; the dashboard makes the large one at most 1600 px and the small one 480 px.
const (
	maxBytes     = 3 << 20
	maxLargeSide = 2000
	maxSmallSide = 640
)

var errInvalid = errors.New("invalid image")

// Putter stores one object (objectstore.Client).
type Putter interface {
	Put(ctx context.Context, key, contentType, cacheControl string, body []byte) error
}

// Handler serves POST /admin/uploads/images and /admin/uploads/fetch (fetch.go).
type Handler struct {
	store     Putter
	publicURL string
	pool      *pgxpool.Pool // nil in tests: uploads are not listed for the sweep
}

// NewHandler returns a handler; store nil means images are not set up on this server.
func NewHandler(store Putter, publicURL string, pool *pgxpool.Pool) *Handler {
	return &Handler{store: store, publicURL: publicURL, pool: pool}
}

func (h *Handler) Routes(r chi.Router) {
	r.Post("/uploads/images", h.image)
	r.Post("/uploads/fetch", h.fetch)
}

// Image is the answer: the large image for product pages and the small one for lists.
type Image struct {
	URL      string `json:"url"`
	ThumbURL string `json:"thumbUrl"`
}

func (h *Handler) image(w http.ResponseWriter, r *http.Request) {
	if h.store == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "uploads_off", "رفع الصور غير مفعّل على الخادم بعد.", nil)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 2*maxBytes+(64<<10))
	if err := r.ParseMultipartForm(2 * maxBytes); err != nil {
		httpx.Error(w, http.StatusRequestEntityTooLarge, "too_large", "حجم الصورة كبير جدًا.", map[string]string{"image": "حجم الصورة كبير جدًا."})
		return
	}
	// Parts past the memory limit spill to temp files; remove them when the answer is sent.
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	large, err1 := readImage(r, "large", maxLargeSide)
	small, err2 := readImage(r, "small", maxSmallSide)
	// One format for both sizes: lists derive the thumb address from the large one
	// (-l.webp -> -s.webp), so a mixed pair would point at a file that was never stored.
	if err1 != nil || err2 != nil || large.ext != small.ext {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation_failed", "الصورة غير صالحة.", map[string]string{"image": "اختر صورة JPG أو WebP سليمة."})
		return
	}
	base := auth.TenantID(r).String() + "/" + time.Now().UTC().Format("2006/01") + "/" + uuid.NewString()
	const cache = "public, max-age=31536000, immutable"
	largeKey, smallKey := base+"-l."+large.ext, base+"-s."+small.ext
	if err := h.store.Put(r.Context(), largeKey, large.contentType, cache, large.data); err != nil {
		httpx.Error(w, http.StatusBadGateway, "storage_failed", "تعذّر حفظ الصورة، حاول مرة أخرى.", nil)
		return
	}
	if err := h.store.Put(r.Context(), smallKey, small.contentType, cache, small.data); err != nil {
		httpx.Error(w, http.StatusBadGateway, "storage_failed", "تعذّر حفظ الصورة، حاول مرة أخرى.", nil)
		return
	}
	if h.pool != nil {
		tid := auth.TenantID(r)
		// A failed listing only means this upload is never swept: the image itself is kept.
		if err := db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(r.Context(), `INSERT INTO uploaded_images (tenant_id, key, thumb_key) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`, tid, largeKey, smallKey)
			return err
		}); err != nil {
			slog.Error("list upload for the sweep", "error", err)
		}
	}
	httpx.JSON(w, http.StatusCreated, Image{URL: h.publicURL + "/" + largeKey, ThumbURL: h.publicURL + "/" + smallKey})
}

type checkedImage struct {
	data        []byte
	contentType string
	ext         string
}

// readImage reads one form file and checks, from its content (not its name), that it really is a
// WebP or JPEG image within the size limits.
func readImage(r *http.Request, field string, maxSide int) (checkedImage, error) {
	f, _, err := r.FormFile(field)
	if err != nil {
		return checkedImage{}, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxBytes+1))
	if err != nil {
		return checkedImage{}, err
	}
	if len(data) > maxBytes {
		return checkedImage{}, errInvalid
	}
	img := checkedImage{data: data, contentType: http.DetectContentType(data)}
	var cfg image.Config
	switch img.contentType {
	case "image/webp":
		img.ext = "webp"
		cfg, err = webp.DecodeConfig(bytes.NewReader(data))
	case "image/jpeg":
		img.ext = "jpg"
		cfg, err = jpeg.DecodeConfig(bytes.NewReader(data))
	default:
		return checkedImage{}, errInvalid
	}
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > maxSide || cfg.Height > maxSide {
		return checkedImage{}, errInvalid
	}
	return img, nil
}
