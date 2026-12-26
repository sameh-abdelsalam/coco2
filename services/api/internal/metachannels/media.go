package metachannels

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/events"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/webhooks"
)

// The chats' pictures, videos and voices (owner, 2026-12-26). A customer's file is copied from Meta
// to object storage by the worker (Meta keeps it for days only); the store's own is uploaded here and
// sent to Meta as a link. Files are listed in uploaded_images, so they go when the channel or the
// store goes. shortcut: a file opens for whoever has its address (a random name, like every picture);
// use signed addresses if chats ever need more.

// Meta's limits for what a business sends on WhatsApp, the tightest of the three channels.
const (
	maxChatImage = 5 << 20
	maxChatFile  = 16 << 20
	maxIncoming  = 25 << 20 // Messenger's largest attachment
)

// FetchBatch is how many customers' files one pass copies.
const FetchBatch = 10

// fetchTries: after this many failures (about four hours) a file is given up and the chat says it is not available.
const fetchTries = 10

// Files stores the chats' files (objectstore.Client).
type Files interface {
	Put(ctx context.Context, key, contentType, cacheControl string, body []byte) error
	Delete(ctx context.Context, key string) error
}

type mediaStore struct {
	files     Files
	publicURL string
}

func (m mediaStore) link(key string) string { return m.publicURL + "/" + key }

// put stores one file under a random name.
func (m mediaStore) put(ctx context.Context, tid uuid.UUID, f chatFile) (string, error) {
	key := tid.String() + "/chat/" + time.Now().UTC().Format("2006/01") + "/" + uuid.NewString() + "." + f.ext
	return key, m.files.Put(ctx, key, f.contentType, "public, max-age=31536000, immutable", f.data)
}

// list records a stored file as used, so it is deleted with the store (billing/purge.go).
func (m mediaStore) list(ctx context.Context, tx pgx.Tx, tid uuid.UUID, key string) error {
	_, err := tx.Exec(ctx, `INSERT INTO uploaded_images (tenant_id, key, thumb_key, used_at) VALUES ($1, $2, $2, NOW())`, tid, key)
	return err
}

// WithMedia turns the chats' files on.
func (h *Handler) WithMedia(files Files, publicURL string) { h.media = mediaStore{files, publicURL} }

// WithMedia turns the chats' files on for the worker.
func (s *Sender) WithMedia(files Files, publicURL string) { s.media = mediaStore{files, publicURL} }

type chatFile struct {
	data             []byte
	contentType, ext string
}

// readChatFile names a file from its content, never from what the sender called it; ok is false for
// anything a chat does not show (a page or a script must never be served from our address).
func readChatFile(data []byte) (f chatFile, ok bool) {
	f.data = data
	if len(data) > 12 && string(data[4:8]) == "ftyp" {
		switch brand := string(data[8:12]); {
		case brand == "M4A " || brand == "M4B ":
			f.contentType, f.ext = "audio/mp4", "m4a"
		case brand == "qt  ":
			f.contentType, f.ext = "video/quicktime", "mov"
		case strings.HasPrefix(brand, "3g"):
			f.contentType, f.ext = "video/3gpp", "3gp"
		case brand == "avif" || brand == "heic" || brand == "heix" || brand == "mif1":
			return f, false
		default:
			f.contentType, f.ext = "video/mp4", "mp4"
		}
		return f, true
	}
	switch kind := http.DetectContentType(data); kind {
	case "image/jpeg":
		f.contentType, f.ext = kind, "jpg"
	case "image/png":
		f.contentType, f.ext = kind, "png"
	case "image/webp":
		f.contentType, f.ext = kind, "webp"
	case "image/gif":
		f.contentType, f.ext = kind, "gif"
	case "video/webm":
		f.contentType, f.ext = kind, "webm"
	case "application/pdf":
		f.contentType, f.ext = kind, "pdf"
	case "application/ogg":
		f.contentType, f.ext = "audio/ogg; codecs=opus", "ogg"
	case "audio/wave":
		f.contentType, f.ext = "audio/wav", "wav"
	case "audio/mpeg":
		f.contentType, f.ext = kind, "mp3"
	default:
		switch {
		case bytes.HasPrefix(data, []byte("#!AMR")):
			f.contentType, f.ext = "audio/amr", "amr"
		case len(data) > 2 && data[0] == 0xFF && data[1]&0xF6 == 0xF0:
			f.contentType, f.ext = "audio/aac", "aac"
		case len(data) > 2 && data[0] == 0xFF && data[1]&0xE0 == 0xE0: // MP3 with no ID3 tag
			f.contentType, f.ext = "audio/mpeg", "mp3"
		default:
			return f, false
		}
	}
	return f, true
}

// outgoingFile checks what the merchant sends against what the customer's app can open.
func outgoingFile(kind string, data []byte) (chatFile, string) {
	f, ok := readChatFile(data)
	switch kind {
	case "image":
		if !ok || (f.ext != "jpg" && f.ext != "png") {
			return f, "اختر صورة JPG أو PNG سليمة."
		}
		if len(data) > maxChatImage {
			return f, "الحد الأقصى لحجم الصورة 5 ميجابايت."
		}
	case "video":
		if !ok || f.ext != "mp4" {
			return f, "اختر فيديو بصيغة MP4."
		}
	case "audio":
		if f.ext == "webm" {
			ogg, err := webmToOgg(data)
			if err != nil {
				return f, "تعذّرت قراءة التسجيل. سجّل الرسالة مرة أخرى."
			}
			return chatFile{ogg, "audio/ogg; codecs=opus", "ogg"}, ""
		}
		if f.ext == "mp4" { // Safari records sound in the same container as a video
			f.contentType, f.ext = "audio/mp4", "m4a"
		}
		if !ok || (f.ext != "ogg" && f.ext != "m4a" && f.ext != "wav") {
			return f, "تعذّرت قراءة التسجيل. سجّل الرسالة مرة أخرى."
		}
	default:
		return f, "نوع الملف غير مدعوم."
	}
	return f, ""
}

// replyMedia queues a picture, a video or a voice: multipart `kind` (image, video, audio), `file`,
// and `text`, the words under a picture or video (WhatsApp only).
func (h *Handler) replyMedia(w http.ResponseWriter, r *http.Request) {
	id, err := uuid.Parse(chi.URLParam(r, "id"))
	if err != nil {
		httpx.Error(w, http.StatusNotFound, "not_found", "المحادثة غير موجودة.", nil)
		return
	}
	if h.media.files == nil {
		httpx.Error(w, http.StatusServiceUnavailable, "uploads_off", "إرسال الملفات غير مفعّل على الخادم بعد.", nil)
		return
	}
	refuse := func(why string) {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", why, map[string]string{"file": why})
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxChatFile+(64<<10))
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		httpx.Error(w, http.StatusRequestEntityTooLarge, "too_large", "الحد الأقصى لحجم الملف 16 ميجابايت.", map[string]string{"file": "الحد الأقصى لحجم الملف 16 ميجابايت."})
		return
	}
	defer func() { _ = r.MultipartForm.RemoveAll() }()
	part, _, err := r.FormFile("file")
	if err != nil {
		refuse("اختر ملفًا.")
		return
	}
	defer part.Close()
	data, err := io.ReadAll(part)
	if err != nil {
		httpx.Internal(w)
		return
	}
	kind, text := r.FormValue("kind"), strings.TrimSpace(r.FormValue("text"))
	file, why := outgoingFile(kind, data)
	if why == "" && utf8.RuneCountInString(text) > maxReply {
		why = "الرسالة بحد أقصى 1000 حرف."
	}
	if why != "" {
		refuse(why)
		return
	}
	// The chat is checked before the file is stored; queue checks it again as it writes.
	tid := auth.TenantID(r)
	var channel, status string
	var last *time.Time
	err = db.WithTenantTx(r.Context(), h.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `SELECT ch.kind, ch.status, c.last_customer_message_at
			FROM conversations c JOIN meta_channels ch ON ch.id = c.channel_id WHERE c.id = $1`, id).Scan(&channel, &status, &last)
	})
	switch {
	case err != nil:
	case status != "connected":
		err = errReconnect
	case !canReply(channel, last, time.Now()):
		err = errClosed
	case text != "" && (channel != "whatsapp" || kind == "audio"):
		refuse("أرسل النص في رسالة وحده.")
		return
	}
	if err != nil {
		answerQueued(w, Message{}, err)
		return
	}
	key, err := h.media.put(r.Context(), tid, file)
	if err != nil {
		slog.Error("chat file", "error", err)
		httpx.Error(w, http.StatusBadGateway, "storage_failed", "تعذّر حفظ الملف، حاول مرة أخرى.", nil)
		return
	}
	msg, err := h.queue(r, id, Message{Kind: kind, Text: text, MediaType: file.contentType, MediaURL: h.media.link(key)}, key)
	if err != nil {
		_ = h.media.files.Delete(context.WithoutCancel(r.Context()), key)
	}
	answerQueued(w, msg, err)
}

// FetchDue copies the customers' files that are due from Meta to object storage. It returns how many
// it took.
func (s *Sender) FetchDue(ctx context.Context) (int, error) {
	if s.media.files == nil {
		return 0, nil
	}
	rows, err := s.pool.Query(ctx, `UPDATE chat_media_due SET attempts = attempts + 1, next_try_at = NOW() + $2::interval
		WHERE message_id IN (SELECT message_id FROM chat_media_due WHERE next_try_at <= NOW()
			ORDER BY next_try_at LIMIT $1 FOR UPDATE SKIP LOCKED)
		RETURNING message_id, tenant_id, attempts`, FetchBatch, sendLease.String())
	if err != nil {
		return 0, err
	}
	type job struct {
		ID, Tenant uuid.UUID
		Attempts   int
	}
	jobs, err := pgx.CollectRows(rows, pgx.RowToStructByPos[job])
	if err != nil {
		return 0, err
	}
	for _, j := range jobs {
		err := s.fetchOne(ctx, j.Tenant, j.ID)
		if err != nil && j.Attempts < fetchTries && !errors.Is(err, errNoFile) {
			// Again after 30 s, 1, 2, 4 minutes and on, about four hours in all.
			wait := time.Duration(30<<(j.Attempts-1)) * time.Second
			if _, err := s.pool.Exec(ctx, `UPDATE chat_media_due SET next_try_at = NOW() + $2::interval WHERE message_id = $1`, j.ID, wait.String()); err != nil {
				return 0, err
			}
			continue
		}
		if err != nil {
			slog.Warn("chat file not copied", "message", j.ID, "error", err)
			if err := s.fetched(ctx, j.Tenant, j.ID, "", ""); err != nil {
				return 0, err
			}
		}
		if _, err := s.pool.Exec(ctx, `DELETE FROM chat_media_due WHERE message_id = $1`, j.ID); err != nil {
			return 0, err
		}
	}
	return len(jobs), nil
}

// errNoFile: trying again cannot help (too large, or a kind the chat does not show).
var errNoFile = errors.New("metachannels: no file to show")

func (s *Sender) fetchOne(ctx context.Context, tid, msgID uuid.UUID) error {
	var kind, msgKind, source string
	err := db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		return tx.QueryRow(ctx, `SELECT ch.kind, m.kind, m.media_source FROM messages m JOIN meta_channels ch ON ch.id = m.channel_id
			WHERE m.id = $1`, msgID).Scan(&kind, &msgKind, &source)
	})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && source == "") {
		return nil // copied already, or the chat is gone
	}
	if err != nil {
		return err
	}
	var data []byte
	if kind == "whatsapp" {
		data, err = s.whatsAppFile(ctx, source)
	} else {
		data, err = download(ctx, mediaHTTP, source, "")
	}
	if err != nil {
		return err
	}
	f, ok := readChatFile(data)
	if !ok {
		return errNoFile
	}
	if msgKind == "audio" && f.ext == "mp4" {
		f.contentType, f.ext = "audio/mp4", "m4a"
	}
	key, err := s.media.put(ctx, tid, f)
	if err != nil {
		return err
	}
	if err := s.fetched(ctx, tid, msgID, key, f.contentType); err != nil {
		_ = s.media.files.Delete(context.WithoutCancel(ctx), key)
		return err
	}
	return nil
}

// fetched ends the wait for a file: copied under key, or not available (no key).
func (s *Sender) fetched(ctx context.Context, tid, msgID uuid.UUID, key, contentType string) error {
	return db.WithTenantTx(ctx, s.pool, tid, func(tx pgx.Tx) error {
		var conv uuid.UUID
		err := tx.QueryRow(ctx, `UPDATE messages SET media_key = $2, media_type = $3, media_source = '' WHERE id = $1 RETURNING conversation_id`,
			msgID, key, contentType).Scan(&conv)
		if errors.Is(err, pgx.ErrNoRows) && key == "" {
			return nil
		}
		if err != nil {
			return err
		}
		if key != "" {
			if err := s.media.list(ctx, tx, tid, key); err != nil {
				return err
			}
		}
		return events.Notify(ctx, tx, tid, "inbox.message", map[string]string{"conversationId": conv.String()})
	})
}

// whatsAppFile reads a file by its media id: Graph gives an address that opens only with the token.
func (s *Sender) whatsAppFile(ctx context.Context, id string) ([]byte, error) {
	if s.systemToken == "" {
		return nil, errors.New("metachannels: META_SYSTEM_TOKEN is not set")
	}
	var at struct {
		URL string `json:"url"`
	}
	if err := graph(ctx, http.MethodGet, "/"+url.PathEscape(id), url.Values{"access_token": {s.systemToken}}, nil, &at); err != nil {
		return nil, err
	}
	u, err := url.Parse(at.URL)
	if err != nil || !tokenHost(u) {
		return nil, fmt.Errorf("%w: address outside Meta", errNoFile)
	}
	return download(ctx, mediaHTTP, at.URL, s.systemToken)
}

// tokenHost: CoCo's token goes to Meta's own file host only.
var tokenHost = func(u *url.URL) bool {
	return u.Scheme == "https" && u.Port() == "" && (strings.HasSuffix(u.Hostname(), ".fbsbx.com") || strings.HasSuffix(u.Hostname(), ".facebook.com"))
}

// mediaHTTP reads files from public addresses only, and never follows a redirect with the token on
// it; tests replace it.
var mediaHTTP = &http.Client{Timeout: 60 * time.Second, Transport: webhooks.PublicTransport(),
	CheckRedirect: func(_ *http.Request, via []*http.Request) error {
		if len(via) > 4 || via[0].Header.Get("Authorization") != "" {
			return http.ErrUseLastResponse
		}
		return nil
	}}

func download(ctx context.Context, c *http.Client, link, token string) ([]byte, error) {
	u, err := url.Parse(link)
	if err != nil || u.Host == "" {
		return nil, errNoFile
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, link, nil)
	if err != nil {
		return nil, errNoFile
	}
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	req.Header.Set("User-Agent", "CoCoOrders")
	res, err := c.Do(req)
	if err != nil {
		return nil, errors.New("metachannels: file not reached") // the error names the signed address
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("metachannels: file answered %d", res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, maxIncoming+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxIncoming {
		return nil, errNoFile
	}
	return data, nil
}
