package metachannels

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"koko/services/api/internal/auth"
	"koko/services/api/internal/db"
	"koko/services/api/internal/platform/httpx"
)

// Automatic answers to post comments (plan M1). Owner 2026-12-05: CoCo never shows comments and
// the merchant never replies to one by hand; the store only sets the rule: which words, the public
// reply under the comment and one private message to the commenter (Meta: once per comment, within
// 7 days).

// comment is a new comment on a Facebook page post or an Instagram media.
type comment struct {
	channelExternalID string // page id or Instagram account id
	commentID         string
	fromID            string
	text              string
	instagram         bool
}

type commentBody struct {
	Object string `json:"object"`
	Entry  []struct {
		ID      string `json:"id"`
		Changes []struct {
			Field string `json:"field"`
			Value struct {
				Item      string `json:"item"` // Facebook feed: comment, post, reaction, ...
				Verb      string `json:"verb"` // add, edited, remove
				CommentID string `json:"comment_id"`
				ParentID  string `json:"parent_id"`
				PostID    string `json:"post_id"`
				Message   string `json:"message"`
				ID        string `json:"id"`   // Instagram comment id
				Text      string `json:"text"` // Instagram comment text
				From      struct {
					ID string `json:"id"`
				} `json:"from"`
			} `json:"value"`
		} `json:"changes"`
	} `json:"entry"`
}

// parseComments reads new top-level comments by people other than the page or account itself.
// Replies inside a thread are left alone: answering them would answer our own answers' threads.
func parseComments(raw []byte) ([]comment, error) {
	var b commentBody
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, err
	}
	var out []comment
	for _, e := range b.Entry {
		for _, c := range e.Changes {
			v := c.Value
			switch {
			case b.Object == "page" && c.Field == "feed" && v.Item == "comment" && v.Verb == "add":
				if v.From.ID == e.ID || v.CommentID == "" || (v.ParentID != "" && v.ParentID != v.PostID) {
					continue
				}
				out = append(out, comment{channelExternalID: e.ID, commentID: v.CommentID, fromID: v.From.ID, text: v.Message})
			case b.Object == "instagram" && c.Field == "comments":
				if v.From.ID == e.ID || v.ID == "" || v.ParentID != "" {
					continue
				}
				out = append(out, comment{channelExternalID: e.ID, commentID: v.ID, fromID: v.From.ID, text: v.Text, instagram: true})
			}
		}
	}
	return out, nil
}

type commentRule struct {
	Enabled     bool   `json:"enabled"`
	Words       string `json:"words"`
	PublicText  string `json:"publicText"`
	PrivateText string `json:"privateText"`
}

// matches: no words means every comment; otherwise one of the words (comma or new line separated)
// appears in the comment, case ignored.
func (r commentRule) matches(text string) bool {
	text = strings.ToLower(text)
	any := false
	for _, w := range strings.FieldsFunc(r.Words, func(c rune) bool { return c == ',' || c == '\n' || c == '،' }) {
		w = strings.ToLower(strings.TrimSpace(w))
		if w == "" {
			continue
		}
		any = true
		if strings.Contains(text, w) {
			return true
		}
	}
	return !any
}

// answerComments answers each new comment of a webhook body once, by its store's rule.
func answerComments(ctx context.Context, pool *pgxpool.Pool, s *Sender, body []byte) error {
	list, err := parseComments(body)
	if err != nil || len(list) == 0 || s == nil {
		return nil // the body was already parsed as messages; a non-comment body gives nothing
	}
	var errs []error
	for _, c := range list {
		if err := s.answerComment(ctx, pool, c); err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

func (s *Sender) answerComment(ctx context.Context, pool *pgxpool.Pool, c comment) error {
	var tid uuid.UUID
	err := pool.QueryRow(ctx, `SELECT tenant_id FROM meta_channel_routes WHERE external_id = $1`, c.channelExternalID).Scan(&tid)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	var rule commentRule
	var channelID uuid.UUID
	var sealed []byte
	fresh := false
	err = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT r.enabled, r.words, r.public_text, r.private_text, ch.id, ch.sealed_token
			FROM meta_comment_reply r, meta_channels ch
			WHERE r.tenant_id = $1 AND ch.external_id = $2 AND ch.status = 'connected'`, tid, c.channelExternalID).
			Scan(&rule.Enabled, &rule.Words, &rule.PublicText, &rule.PrivateText, &channelID, &sealed)
		if err != nil || !rule.Enabled || !rule.matches(c.text) {
			return err
		}
		// Claimed before sending: a retried webhook finds the row and answers nothing.
		tag, err := tx.Exec(ctx, `INSERT INTO meta_comment_answers (tenant_id, channel_id, comment_id) VALUES ($1, $2, $3)
			ON CONFLICT DO NOTHING`, tid, channelID, c.commentID)
		fresh = tag.RowsAffected() == 1
		return err
	})
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !fresh) {
		return nil
	}
	if err != nil {
		return err
	}
	token, err := s.seal.open(tid, c.channelExternalID, sealed)
	if err != nil {
		return err
	}
	// shortcut: one try per comment, no retry queue; a failure is kept on the row. Move to meta_outbox if failures show up.
	sendErr := sendCommentAnswer(ctx, c, rule, token)
	if sendErr != nil {
		_ = db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE meta_comment_answers SET error = $3 WHERE channel_id = $1 AND comment_id = $2`,
				channelID, c.commentID, sendErr.Error())
			return err
		})
	}
	return sendErr
}

// sendCommentAnswer posts the public reply under the comment and the private message, each only
// when its text is set. Both go out with the page token (Instagram too: its page token).
func sendCommentAnswer(ctx context.Context, c comment, r commentRule, token string) error {
	q := url.Values{"access_token": {token}}
	var errs []error
	if t := strings.TrimSpace(r.PublicText); t != "" {
		path := "/" + url.PathEscape(c.commentID) + "/comments"
		if c.instagram {
			path = "/" + url.PathEscape(c.commentID) + "/replies"
		}
		errs = append(errs, graph(ctx, http.MethodPost, path, q, map[string]string{"message": t}, nil))
	}
	if t := strings.TrimSpace(r.PrivateText); t != "" {
		errs = append(errs, graph(ctx, http.MethodPost, "/me/messages", q, map[string]any{
			"recipient": map[string]string{"comment_id": c.commentID}, "message": map[string]string{"text": t},
		}, nil))
	}
	return errors.Join(errs...)
}

// commentRuleLimit keeps each text inside Meta's message size with room to spare.
const commentRuleLimit = 1000

func (h *Handler) getCommentRule(w http.ResponseWriter, r *http.Request) {
	ctx, tid := r.Context(), auth.TenantID(r)
	var rule commentRule
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		err := tx.QueryRow(ctx, `SELECT enabled, words, public_text, private_text FROM meta_comment_reply WHERE tenant_id = $1`, tid).
			Scan(&rule.Enabled, &rule.Words, &rule.PublicText, &rule.PrivateText)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, rule)
}

func (h *Handler) saveCommentRule(w http.ResponseWriter, r *http.Request) {
	var in commentRule
	if err := httpx.DecodeJSON(r, &in, 16<<10); err != nil {
		httpx.Error(w, http.StatusBadRequest, "bad_request", "بيانات غير صالحة.", nil)
		return
	}
	in.PublicText, in.PrivateText = strings.TrimSpace(in.PublicText), strings.TrimSpace(in.PrivateText)
	fields := map[string]string{}
	if in.Enabled && in.PublicText == "" && in.PrivateText == "" {
		fields["publicText"] = "اكتب الرد على التعليق أو الرسالة الخاصة."
	}
	for k, v := range map[string]string{"words": in.Words, "publicText": in.PublicText, "privateText": in.PrivateText} {
		if utf8.RuneCountInString(v) > commentRuleLimit {
			fields[k] = "النص أطول من المسموح (1000 حرف)."
		}
	}
	if len(fields) > 0 {
		httpx.Error(w, http.StatusUnprocessableEntity, "validation", "راجع الحقول.", fields)
		return
	}
	ctx, tid := r.Context(), auth.TenantID(r)
	err := db.WithTenantTx(ctx, h.pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO meta_comment_reply (tenant_id, enabled, words, public_text, private_text)
			VALUES ($1, $2, $3, $4, $5) ON CONFLICT (tenant_id) DO UPDATE SET enabled = EXCLUDED.enabled, words = EXCLUDED.words,
				public_text = EXCLUDED.public_text, private_text = EXCLUDED.private_text, updated_at = NOW()`,
			tid, in.Enabled, in.Words, in.PublicText, in.PrivateText)
		return err
	})
	if err != nil {
		httpx.Internal(w)
		return
	}
	httpx.JSON(w, http.StatusOK, in)
}
