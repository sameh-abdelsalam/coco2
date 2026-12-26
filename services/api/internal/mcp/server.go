package mcp

import (
	"coco/services/api/internal/events"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"

	"coco/services/api/internal/catalog"
	"coco/services/api/internal/platform/httpx"
	"coco/services/api/internal/platform/ratelimit"
	"coco/services/api/internal/themes"
	"coco/services/api/internal/uploads"
)

// The MCP endpoint (POST /api/v1/mcp, "Streamable HTTP" with JSON answers): JSON-RPC 2.0 with
// initialize, tools/list and tools/call. The AI tool sends "Authorization: Bearer coco_ai_...".

const protocolVersion = "2025-06-18"

// Server answers the AI tools.
type Server struct {
	tokens    *Tokens
	designs   *themes.Designs
	catalog   catalog.Store
	storeHost string
	limiter   ratelimit.Limiter // nil: no limit (tests)
	assets    *uploads.Assets   // nil: upload_asset answers that uploads are off
	renderer  Renderer          // nil: render_page answers that it is off
}

// WithAssets lets the AI tools keep images and fonts by link.
func (s *Server) WithAssets(a *uploads.Assets) *Server {
	s.assets = a
	return s
}

// callsPerMinute is how many requests one store's AI tools may send a minute (owner 2026-12-07):
// far above a tool designing a store, low enough that a runaway loop cannot load the server.
const callsPerMinute = 120

func NewServer(tokens *Tokens, designs *themes.Designs, cat catalog.Store, storeHost string) *Server {
	return &Server{tokens: tokens, designs: designs, catalog: cat, storeHost: storeHost}
}

// WithLimiter limits each store's AI tool calls.
func (s *Server) WithLimiter(l ratelimit.Limiter) *Server {
	s.limiter = l
	return s
}

type rpcRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id,omitempty"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params,omitempty"`
}

type rpcError struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
}

type rpcResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *rpcError       `json:"error,omitempty"`
}

// tool is one tool the AI can call.
type tool struct {
	Name        string         `json:"name"`
	Description string         `json:"description"`
	InputSchema map[string]any `json:"inputSchema"`
}

func obj(props map[string]any, required ...string) map[string]any {
	s := map[string]any{"type": "object", "properties": props}
	if len(required) > 0 {
		s["required"] = required
	}
	return s
}

var tools = []tool{
	{"get_theme_contract", "The theme contract: every section id, every data identifier ({{ product.name }}, {{ product.price | money }}...) and the platform blocks a template can place. Read it before writing templates.", obj(map[string]any{})},
	{"get_design", "The store's live full theme (the Liquid template of each page, the theme settings and the CSS; empty means the platform's original design) and the unpublished draft if there is one, with its preview link.", obj(map[string]any{})},
	{"check_template", "Checks one Liquid template without saving it: returns ok or the exact problem to fix (unknown identifier, forbidden script, parse error).", obj(map[string]any{"template": map[string]any{"type": "string"}}, "template")},
	{"save_design", "Checks the design and saves it as a DRAFT: customers keep seeing the live design. Returns a preview link (24 hours) that opens the store with the draft and real data; give it to the merchant. It CHANGES the current design (the draft, or the live design when there is no draft): only the templates you send in sections are set (keys: layout, header, footer, home, product, category, products, search, cart, checkout, track, not_found; an empty template removes it), style replaces the CSS only when sent, themeData keys are merged. Send only what changes. Unsafe or broken templates are refused; the answer's problems lists what blocks publishing (missing pages or platform blocks, pages that fail with the store's data): fix them before showing the merchant. Scripts are not allowed; cart, checkout, tracking and the order form are platform blocks.", obj(map[string]any{
		"sections":  map[string]any{"type": "object", "additionalProperties": map[string]any{"type": "string"}},
		"style":     map[string]any{"type": "string"},
		"themeData": map[string]any{"type": "object"},
	})},
	{"publish_design", "Publishes the draft to the live store. Call it ONLY after the merchant looked at the preview and asked to publish. The replaced design is kept; the merchant can go back to it from the dashboard.", obj(map[string]any{})},
	{"discard_draft", "Deletes the unpublished draft. The live store does not change.", obj(map[string]any{})},
	{"list_products", "The store's products (read only): id, number, name, category, first price, image. Use them to place real products in sections.", obj(map[string]any{"search": map[string]any{"type": "string"}})},
	{"list_categories", "The store's categories (read only): id, name, slug, image.", obj(map[string]any{})},
	{"get_store_link", "The address of the live store, to look at the result.", obj(map[string]any{})},
}

// Routes: POST /mcp (and GET answers 405, as the transport allows when no stream is offered).
func (s *Server) Routes(r chi.Router) {
	r.Post("/mcp", s.handle)
	r.Get("/mcp", func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusMethodNotAllowed) })
	// The same tools over plain HTTP, for AI tools without MCP: GET /ai/tools lists them,
	// POST /ai/tools/{name} with the arguments as the JSON body calls one.
	r.Get("/ai/tools", func(w http.ResponseWriter, r *http.Request) {
		if _, _, ok := s.tenantOf(w, r); ok {
			httpx.JSON(w, http.StatusOK, map[string]any{"tools": tools})
		}
	})
	r.Post("/ai/tools/{name}", s.restCall)
}

// restCall runs one tool over plain HTTP: 200 {"result": ...} or 422 {"error": ...}.
func (s *Server) restCall(w http.ResponseWriter, r *http.Request) {
	tid, canPublish, ok := s.tenantOf(w, r)
	if !ok {
		return
	}
	name := chi.URLParam(r, "name")
	known := false
	for _, t := range tools {
		known = known || t.Name == name
	}
	if !known {
		httpx.Error(w, http.StatusNotFound, "not_found", "أداة غير معروفة: "+name, nil)
		return
	}
	args, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "طلب غير صالح.", nil)
		return
	}
	if len(strings.TrimSpace(string(args))) == 0 {
		args = []byte("{}")
	}
	text, isErr := s.callAs(r.Context(), tid, canPublish, name, args)
	var result any = text
	if json.Valid([]byte(text)) {
		result = json.RawMessage(text)
	}
	if isErr {
		httpx.JSON(w, http.StatusUnprocessableEntity, map[string]any{"error": text})
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"result": result})
}

// tenantOf checks the store's AI token and the per-store call limit; false means it already answered.
func (s *Server) tenantOf(w http.ResponseWriter, r *http.Request) (uuid.UUID, bool, bool) {
	token := strings.TrimSpace(strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer "))
	if token == "" {
		writeUnauthorized(w)
		return uuid.Nil, false, false
	}
	tid, canPublish, err := s.tokens.Tenant(r.Context(), token)
	if errors.Is(err, ErrUnknownToken) {
		writeUnauthorized(w)
		return uuid.Nil, false, false
	}
	if errors.Is(err, ErrNotSubscribed) {
		httpx.Error(w, http.StatusForbidden, "not_subscribed", notSubscribedMsg, nil)
		return uuid.Nil, false, false
	}
	if err != nil {
		// A failed lookup is not a bad token: the tool stays connected, the platform is not answering.
		httpx.Internal(w)
		return uuid.Nil, false, false
	}
	if s.limiter != nil {
		// A limiter error lets the call through: Redis trouble must not cut the tools off.
		if ok, _, _, err := s.limiter.Allow(r.Context(), "mcp:"+tid.String(), callsPerMinute, time.Minute); err == nil && !ok {
			httpx.Error(w, http.StatusTooManyRequests, "rate_limited", "طلبات كثيرة من أدوات الذكاء الاصطناعي. انتظر دقيقة ثم حاول مجددًا.", nil)
			return uuid.Nil, false, false
		}
	}
	return tid, canPublish, true
}

// goesLive names the tools that change what customers see at once, or delete.
var goesLive = map[string]bool{"publish_design": true, "publish_page": true, "rollback_design": true, "rollback_page": true, "delete_page": true}

const draftsOnlyMsg = "هذه الأداة مسموح لها بتجهيز المسودات فقط. أرسل رابط المعاينة للتاجر، والنشر أو الحذف يتم من لوحة التحكم."

// callAs runs a tool with what the token allows: one that only prepares drafts never goes live.
func (s *Server) callAs(ctx context.Context, tid uuid.UUID, canPublish bool, name string, args json.RawMessage) (string, bool) {
	if !canPublish && goesLive[name] {
		return draftsOnlyMsg, true
	}
	return s.call(ctx, tid, name, args)
}

func (s *Server) handle(w http.ResponseWriter, r *http.Request) {
	tid, canPublish, ok := s.tenantOf(w, r)
	if !ok {
		return
	}
	body, err := io.ReadAll(io.LimitReader(r.Body, 2<<20))
	if err != nil {
		http.Error(w, "bad request", http.StatusBadRequest)
		return
	}
	var req rpcRequest
	if err := json.Unmarshal(body, &req); err != nil {
		writeRPC(w, rpcResponse{JSONRPC: "2.0", ID: json.RawMessage("null"), Error: &rpcError{-32700, "parse error"}})
		return
	}
	if len(req.ID) == 0 { // a notification (for example notifications/initialized): no answer
		w.WriteHeader(http.StatusAccepted)
		return
	}
	res := rpcResponse{JSONRPC: "2.0", ID: req.ID}
	switch req.Method {
	case "initialize":
		res.Result = map[string]any{
			"protocolVersion": protocolVersion,
			"capabilities":    map[string]any{"tools": map[string]any{}},
			"serverInfo":      map[string]any{"name": "coco-store-design", "version": "1.0.0"},
			"instructions":    "You are the senior front-end engineer and designer of one CoCo Orders store. Call get_started first, then get_theme_contract and get_design. A new theme starts from get_starter_theme (a complete working theme) and is rewritten for this store; a change to an existing theme uses edit_design (exact find and replace) or save_design (whole templates). Verify every change with render_page (the real HTML customers get) before you send the merchant the preview link. The store also has landing pages and own pages (<store>/<slug>, each may hold the order form): list_pages, get_page, save_page, edit_page, publish_page; when the merchant says landing page (صفحة هبوط) use these, never the home design. Product data, prices, stock and orders cannot be changed here. Answer the merchant in their language (usually Egyptian Arabic), short and without technical words. The full guide: GET /api/v1/ai/llms.txt.",
		}
	case "ping":
		res.Result = map[string]any{}
	case "tools/list":
		res.Result = map[string]any{"tools": tools}
	case "tools/call":
		var p struct {
			Name      string          `json:"name"`
			Arguments json.RawMessage `json:"arguments"`
		}
		_ = json.Unmarshal(req.Params, &p)
		text, isErr := s.callAs(r.Context(), tid, canPublish, p.Name, p.Arguments)
		res.Result = map[string]any{"content": []map[string]any{{"type": "text", "text": text}}, "isError": isErr}
	default:
		res.Error = &rpcError{-32601, "method not found: " + req.Method}
	}
	writeRPC(w, res)
}

// currentDesign is what a change starts from: a copy of the draft, or of the live design when
// there is no draft (a save CHANGES the design, owner 2026-12-08).
func (s *Server) currentDesign(ctx context.Context, tid uuid.UUID) (themes.Design, error) {
	d, err := s.designs.GetDraft(ctx, tid)
	base := d.Design
	if errors.Is(err, themes.ErrNoDraft) {
		base, err = s.designs.Get(ctx, tid)
	}
	if err != nil {
		return themes.Design{}, err
	}
	next := themes.Design{Slug: "ai", Sections: map[string]string{}, ThemeData: map[string]any{}, Style: base.Style}
	for k, v := range base.Sections {
		next.Sections[k] = v
	}
	for k, v := range base.ThemeData {
		next.ThemeData[k] = v
	}
	return next, nil
}

// saveDraft checks next as untrusted, saves it as the draft and answers with the preview link and
// every problem that would block publishing (a full theme is test-rendered with the store's data).
func (s *Server) saveDraft(ctx context.Context, tid uuid.UUID, next themes.Design) (string, bool) {
	if f := next.Validate(themes.Untrusted); len(f) > 0 {
		return "لم يُحفظ شيء. أصلح هذه المشكلات ثم أعد الحفظ:\n" + asJSON(f), true
	}
	dr, err := s.designs.SaveDraft(ctx, tid, next)
	if err != nil {
		return "تعذّر الحفظ، حاول مرة أخرى.", true
	}
	link := s.designs.PreviewLink(ctx, tid, s.storeHost, dr.PreviewToken)
	out := map[string]any{"saved": "draft", "previewUrl": link, "sayToMerchant": askMerchant(link)}
	if f, err := s.designs.Check(ctx, tid, next); err != nil {
		// Unknown is not clean: say the check did not run instead of implying it passed.
		out["problems"] = []string{"تعذّر فحص المسودة الآن؛ أعد الحفظ أو افحص الصفحات باستخدام render_page قبل إرسال الرابط."}
	} else if len(f) > 0 {
		out["problems"] = f
		out["note"] = "حُفظت المسودة لكن لا يمكن نشرها حتى تصلح هذه المشكلات. أصلحها واحفظ قبل أن ترسل الرابط للتاجر."
	} else {
		out["next"] = "افحص الصفحات التي غيرتها بـ render_page قبل إرسال الرابط."
		if advice := s.advice(ctx, tid, next); len(advice) > 0 {
			out["advice"] = advice
			out["next"] = "أصلح كل ما في advice واحفظ مرة أخرى قبل إرسال الرابط للتاجر. لا يمنع النشر، لكنه خطأ يراه الزبون."
		}
	}
	return asJSON(out), false
}

// advice reads the theme's rendered pages for what a customer would find wrong (themes.Advise).
// A page or list that cannot be read is left out: advice never stops a save.
func (s *Server) advice(ctx context.Context, tid uuid.UUID, d themes.Design) []string {
	if s.renderer == nil || !d.IsFull() {
		return nil
	}
	pages := map[string]string{}
	for _, page := range themes.StorePages {
		if html, err := s.renderer.RenderDesign(ctx, tid, d, themes.Ask{Page: page}); err == nil {
			pages[page] = html
		}
	}
	list, err := s.designs.Pages(ctx, tid)
	if err != nil {
		return nil
	}
	own := make([]string, 0, len(list))
	for _, l := range list {
		own = append(own, l.Slug)
	}
	return themes.Advise(d, pages, s.designs.StoreLink(ctx, tid, s.storeHost), own)
}

func writeRPC(w http.ResponseWriter, res rpcResponse) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(res)
}

// writeUnauthorized asks for the store's AI token; the body is JSON because the tool reads it.
func writeUnauthorized(w http.ResponseWriter) {
	w.Header().Set("WWW-Authenticate", `Bearer realm="coco"`)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	_, _ = io.WriteString(w, `{"error":"اربط الأداة من الإعدادات > ستايل المتجر وانسخ رمز الربط."}`)
}

func asJSON(v any) string {
	b, _ := json.MarshalIndent(v, "", " ")
	return string(b)
}

// writes names the tools that change the store and the live area their pages follow.
var writes = map[string]string{
	"save_design": "theme", "publish_design": "theme", "discard_draft": "theme", "rollback_design": "theme", "upload_asset": "theme",
	"edit_design": "theme", "save_page": "pages", "edit_page": "pages", "publish_page": "pages", "discard_page_draft": "pages", "delete_page": "pages", "rollback_page": "pages",
}

// call runs one tool and, when it changed the store, tells the open dashboard pages (the same
// areas as the dashboard's own saves under /admin/theme and /admin/pages).
func (s *Server) call(ctx context.Context, tid uuid.UUID, name string, args json.RawMessage) (string, bool) {
	text, isErr := s.run(ctx, tid, name, args)
	if area, ok := writes[name]; ok && !isErr {
		events.Publish(tid, area+".changed", nil)
	}
	return text, isErr
}

// run runs one tool; the text is what the AI reads, isErr says it should fix something.
func (s *Server) run(ctx context.Context, tid uuid.UUID, name string, args json.RawMessage) (string, bool) {
	if text, isErr, ok := s.callPage(ctx, tid, name, args); ok {
		return text, isErr
	}
	if text, isErr, ok := s.callTheme(ctx, tid, name, args); ok {
		return text, isErr
	}
	if text, isErr, ok := s.callEngineer(ctx, tid, name, args); ok {
		return text, isErr
	}
	switch name {
	case "get_theme_contract":
		return asJSON(themes.Contract), false
	case "get_design":
		d, err := s.designs.Get(ctx, tid)
		if err != nil {
			return "تعذّر قراءة التصميم، حاول مرة أخرى.", true
		}
		out := map[string]any{"live": d, "draft": nil}
		if dr, err := s.designs.GetDraft(ctx, tid); err == nil {
			out["draft"] = map[string]any{"design": dr.Design, "savedAt": dr.SavedAt, "previewUrl": s.designs.PreviewLink(ctx, tid, s.storeHost, dr.PreviewToken), "previewUntil": dr.PreviewUntil}
		} else if !errors.Is(err, themes.ErrNoDraft) {
			return "تعذّر قراءة المسودة، حاول مرة أخرى.", true
		}
		return asJSON(out), false
	case "publish_design":
		err := s.designs.Publish(ctx, tid)
		if t, ok := problemsText(err); ok {
			return t, true
		}
		switch {
		case errors.Is(err, themes.ErrNoDraft):
			return "لا توجد مسودة. احفظ التصميم أولًا بـ save_design.", true
		case err != nil:
			return "تعذّر النشر، حاول مرة أخرى.", true
		}
		return "نُشر التصميم على المتجر. التصميم السابق محفوظ: rollback_design يرجعه. قل للتاجر ذلك في سطر واحد.", false
	case "discard_draft":
		if err := s.designs.Discard(ctx, tid); err != nil {
			return "تعذّر حذف المسودة، حاول مرة أخرى.", true
		}
		return "حُذفت المسودة، والمتجر كما هو.", false
	case "check_template":
		var a struct {
			Template string `json:"template"`
		}
		_ = json.Unmarshal(args, &a)
		if err := themes.Check(a.Template, themes.Untrusted); err != nil {
			return err.Error(), true
		}
		return "ok", false
	case "save_design":
		// A save CHANGES the design, it does not replace it (owner 2026-12-08): it starts from the
		// current draft (or the live design), sets only the sections sent (an empty template removes
		// that section), the style only when sent, and merges themeData key by key.
		var a struct {
			Sections  map[string]string `json:"sections"`
			Style     *string           `json:"style"`
			ThemeData map[string]any    `json:"themeData"`
		}
		if err := json.Unmarshal(args, &a); err != nil || (len(a.Sections) == 0 && a.Style == nil && len(a.ThemeData) == 0) {
			return "أرسل sections أو style أو themeData على الأقل.", true
		}
		next, err := s.currentDesign(ctx, tid)
		if err != nil {
			return "تعذّر قراءة التصميم الحالي، حاول مرة أخرى.", true
		}
		for k, v := range a.Sections {
			if strings.TrimSpace(v) == "" {
				delete(next.Sections, k)
			} else {
				next.Sections[k] = v
			}
		}
		if a.Style != nil {
			next.Style = *a.Style
		}
		for k, v := range a.ThemeData {
			next.ThemeData[k] = v
		}
		return s.saveDraft(ctx, tid, next)
	case "list_products":
		var a struct {
			Search string `json:"search"`
		}
		_ = json.Unmarshal(args, &a)
		list, err := s.catalog.ListProducts(ctx, tid)
		if err != nil {
			return "تعذّر قراءة المنتجات.", true
		}
		out := []map[string]any{}
		for _, p := range list {
			if p.Status != "" && p.Status != "published" {
				continue
			}
			if a.Search != "" && !strings.Contains(strings.ToLower(p.Name), strings.ToLower(a.Search)) {
				continue
			}
			price := ""
			if len(p.Variants) > 0 {
				price = p.Variants[0].Price.Format()
			}
			out = append(out, map[string]any{"id": p.ID, "number": p.Number, "name": p.Name, "category": p.Category, "price": price, "image": p.Image})
			if len(out) >= 200 {
				break
			}
		}
		return asJSON(out), false
	case "list_categories":
		list, err := s.catalog.ListCategories(ctx, tid)
		if err != nil {
			return "تعذّر قراءة الأقسام.", true
		}
		return asJSON(list), false
	case "get_store_link":
		if link := s.designs.StoreLink(ctx, tid, s.storeHost); link != "" {
			return link, false
		}
		var slug string
		if err := s.tokens.pool.QueryRow(ctx, `SELECT slug FROM tenants WHERE id = $1`, tid).Scan(&slug); err != nil {
			return "تعذّر قراءة رابط المتجر.", true
		}
		return fmt.Sprintf("https://%s.%s/", slug, s.storeHost), false
	}
	return "أداة غير معروفة: " + name, true
}
