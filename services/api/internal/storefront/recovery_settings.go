package storefront

import (
	"fmt"
	"strings"
)

// RecoveryMessage is one recovery message. Each can be turned on or off, sent after its own delay
// (counted from the customer's last activity), with its own text (empty = the default) and its own
// discount code (empty = none).
type RecoveryMessage struct {
	Enabled      bool   `json:"enabled"`
	DelayMinutes int    `json:"delayMinutes"`
	Text         string `json:"text"`
	CouponID     string `json:"couponId,omitempty"`
}

// QuietHours: no message is sent between From and To (store time, hours 0 to 23); the message
// waits for the morning instead.
type QuietHours struct {
	Enabled bool `json:"enabled"`
	From    int  `json:"from"`
	To      int  `json:"to"`
}

// RecoverySettings are everything the merchant controls about abandoned carts
// (store_settings.cart_recovery). Same shape as RecoverySettings in abandoned-carts-store.ts.
type RecoverySettings struct {
	// Enabled turns the WhatsApp messages on; carts are registered either way.
	Enabled bool `json:"enabled"`
	// AbandonAfterMinutes: how long a cart with a phone stays idle before it counts as abandoned.
	AbandonAfterMinutes int `json:"abandonAfterMinutes"`
	// Messages: up to MaxRecoveryMessages, in order; each one after the previous.
	Messages   []RecoveryMessage `json:"messages"`
	QuietHours QuietHours        `json:"quietHours"`
	// SkipLowRate: no messages to customers whose delivery rate is under MinDeliveryRate (%).
	SkipLowRate     bool `json:"skipLowRate"`
	MinDeliveryRate int  `json:"minDeliveryRate"`
	// LowStockLine adds "only N left" when a product in the cart is really running out.
	LowStockLine bool `json:"lowStockLine"`
	// WeeklyLimit: at most this many recovery messages to one phone in 7 days (0 = no limit).
	WeeklyLimit int `json:"weeklyLimit"`

	// Fields saved by the first version (before 2026-11-28); read once and turned into Messages.
	First      *RecoveryMessage `json:"first,omitempty"`
	Second     *RecoveryMessage `json:"second,omitempty"`
	SendCoupon bool             `json:"sendCoupon,omitempty"`
	CouponID   string           `json:"couponId,omitempty"`
}

// MaxRecoveryMessages is how many messages one cart can get.
const MaxRecoveryMessages = 3

// Default texts per message; {name}, {store}, {link} and {coupon} are filled in.
var defaultRecoveryTexts = []string{
	DefaultFirstRecovery,
	DefaultSecondRecovery,
	"مرحبًا {name}، هذه آخر رسالة عن سلتك في {store}. منتجاتك ما زالت في انتظارك: {link}",
}

// DefaultRecoverySettings are what a store that never saved any gets: messages off, a cart counts
// as abandoned after 15 minutes, two messages (30 minutes and a day) and a third one ready but off,
// no sending at night, at most 3 messages a week to one phone.
func DefaultRecoverySettings() RecoverySettings {
	return RecoverySettings{
		AbandonAfterMinutes: 15,
		Messages: []RecoveryMessage{
			{Enabled: true, DelayMinutes: 30},
			{Enabled: true, DelayMinutes: 1440},
			{Enabled: false, DelayMinutes: 2880},
		},
		QuietHours:      QuietHours{Enabled: true, From: 23, To: 9},
		MinDeliveryRate: 50,
		LowStockLine:    true,
		WeeklyLimit:     3,
	}
}

// Normalize fills what an older or partial setting lacks, so the worker and the page always read
// a complete setting.
func (s RecoverySettings) Normalize() RecoverySettings {
	def := DefaultRecoverySettings()
	if len(s.Messages) == 0 && (s.First != nil || s.Second != nil) {
		if s.First != nil {
			s.Messages = append(s.Messages, RecoveryMessage{Enabled: true, DelayMinutes: s.First.DelayMinutes, Text: s.First.Text})
		}
		if s.Second != nil {
			m := RecoveryMessage{Enabled: true, DelayMinutes: s.Second.DelayMinutes, Text: s.Second.Text}
			if s.SendCoupon {
				m.CouponID = s.CouponID
			}
			s.Messages = append(s.Messages, m)
		}
		s.QuietHours, s.MinDeliveryRate, s.LowStockLine, s.WeeklyLimit = def.QuietHours, def.MinDeliveryRate, def.LowStockLine, def.WeeklyLimit
	}
	if len(s.Messages) == 0 {
		s.Messages = def.Messages
	}
	for len(s.Messages) < MaxRecoveryMessages {
		s.Messages = append(s.Messages, RecoveryMessage{DelayMinutes: s.Messages[len(s.Messages)-1].DelayMinutes + 1440})
	}
	if len(s.Messages) > MaxRecoveryMessages {
		s.Messages = s.Messages[:MaxRecoveryMessages]
	}
	if s.AbandonAfterMinutes == 0 {
		s.AbandonAfterMinutes = def.AbandonAfterMinutes
	}
	s.First, s.Second, s.SendCoupon, s.CouponID = nil, nil, false, ""
	return s
}

// Validate returns the field messages for a setting the merchant saves (keys as the page uses).
func (s RecoverySettings) Validate() map[string]string {
	f := map[string]string{}
	if s.AbandonAfterMinutes < 5 || s.AbandonAfterMinutes > 1440 {
		f["abandonAfterMinutes"] = "اكتب مدة بين 5 دقائق و24 ساعة."
	}
	if len(s.Messages) == 0 || len(s.Messages) > MaxRecoveryMessages {
		f["messages"] = fmt.Sprintf("من رسالة واحدة إلى %d رسائل.", MaxRecoveryMessages)
	}
	prev := 0
	for i, m := range s.Messages {
		key := fmt.Sprintf("messages.%d", i)
		if m.DelayMinutes < 5 || m.DelayMinutes > int(SendWindow.Minutes()) {
			f[key+".delayMinutes"] = "اكتب مدة بين 5 دقائق و3 أيام."
		} else if m.Enabled && m.DelayMinutes <= prev {
			f[key+".delayMinutes"] = "اجعل موعد هذه الرسالة بعد الرسالة التي قبلها."
		}
		if m.Enabled {
			prev = m.DelayMinutes
		}
		if len([]rune(m.Text)) > 1000 {
			f[key+".text"] = "نص الرسالة طويل جدًا (1000 حرف على الأكثر)."
		} else if strings.TrimSpace(m.Text) != "" && !strings.Contains(m.Text, "{link}") {
			f[key+".text"] = "أضف {link} إلى النص ليصل العميل إلى سلته."
		}
	}
	if s.QuietHours.From < 0 || s.QuietHours.From > 23 || s.QuietHours.To < 0 || s.QuietHours.To > 23 {
		f["quietHours"] = "اختر ساعات بين 0 و23."
	}
	if s.MinDeliveryRate < 0 || s.MinDeliveryRate > 100 {
		f["minDeliveryRate"] = "اكتب نسبة بين 0 و100."
	}
	if s.WeeklyLimit < 0 || s.WeeklyLimit > 20 {
		f["weeklyLimit"] = "اكتب عددًا بين 0 و20."
	}
	return f
}

// quiet reports whether hour (0-23, store time) falls in the quiet hours; From > To wraps midnight.
func (q QuietHours) quiet(hour int) bool {
	if !q.Enabled || q.From == q.To {
		return false
	}
	if q.From < q.To {
		return hour >= q.From && hour < q.To
	}
	return hour >= q.From || hour < q.To
}
