package orders

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
	"coco/services/api/internal/msglinks"
	"coco/services/api/internal/platform/money"
)

// Money steps, same as the money section of engine.ts.

// errTransferRefUsed is the refusal every path gives when one transfer reference would confirm a
// second order of a store: the checks while an order is locked, and the database's unique index
// (migration 0051) when two callers race past them. The automatic match reads it before spending a
// receipt; a race that still reaches the insert fails the transaction, which the next pass retries
// with the reference then visible and skipped.
var errTransferRefUsed = &StepError{Message: "رقم العملية هذا مسجّل على طلب آخر."}

// stepConfirmTransfer records a wallet transfer by hand (a late transfer, or one the merchant checked).
func stepConfirmTransfer(s *step, in ActionInput) error {
	o := &s.order
	missing := MoneySummary(*o).PrepaidMissing
	ref := strings.TrimSpace(in.Reference)
	amount := money.FromEGP(in.Amount)
	if ref == "" {
		return refuse("اكتب رقم العملية.")
	}
	if amount <= 0 {
		return refuse("اكتب المبلغ الذي وصل.")
	}
	// A transfer confirms the order only with the exact amount owed (owner, 2026-11-30: a manual
	// confirmation used to accept any amount, even one pound), the same rule as the automatic match.
	if amount != missing {
		return refuse("المبلغ يجب أن يساوي المطلوب بالضبط (%s).", missing.Format())
	}
	for _, e := range o.Ledger {
		if e.Reference == ref {
			return refuse("رقم العملية هذا مسجّل من قبل.")
		}
	}
	// The same transaction number must never confirm two orders (audit A19): check every order of
	// the store and the transfers CoCo Pay read.
	var used bool
	if err := s.tx.QueryRow(s.ctx, `SELECT EXISTS(SELECT 1 FROM order_money_ledger WHERE tenant_id = $1 AND kind = 'transfer' AND reference = $2 AND order_id <> $3::uuid)
		OR EXISTS(SELECT 1 FROM incoming_transfers WHERE tenant_id = $1 AND reference = $2 AND order_id IS NOT NULL AND order_id <> $3::uuid)`,
		s.tid, ref, o.ID).Scan(&used); err != nil {
		return err
	}
	if used {
		return errTransferRefUsed
	}
	channel := ""
	if o.Transfer != nil {
		channel = o.Transfer.Channel
	}
	if err := clearUnmatched(s.ctx, s.tx, s.tid, ref); err != nil {
		return err
	}
	s.addMoney(MoneyEntry{Kind: "transfer", Amount: amount, Channel: channel, Reference: ref, By: s.actor.Name})
	done := amount >= missing
	if o.Transfer != nil {
		t := *o.Transfer
		if done {
			t.State = "matched"
		}
		t.Reference = ref
		o.Transfer = &t
	}
	s.log("money", fmt.Sprintf("تأكيد تحويل %s يدويًا عبر %s، رقم العملية %s", amount.Format(), integrationName(s, channel), ref))
	if done {
		return startConfirmation(s)
	}
	return nil
}

// stepRemindTransfer sends the transfer reminder (by WhatsApp when it can be used) and starts a new
// waiting time.
func stepRemindTransfer(s *step, _ ActionInput) error {
	o := &s.order
	t := *o.Transfer
	minutes := t.TimeoutMinutes
	if minutes <= 0 {
		p, err := LoadPrepay(s.ctx, s.tx, s.tid, t.Channel)
		if err != nil {
			return err
		}
		minutes = p.TimeoutMinutes
	}
	t.State, t.FailReason = "awaiting", ""
	t.Deadline = s.now.Add(time.Duration(minutes) * time.Minute).UTC().Format(time.RFC3339)
	// A reminder sent by hand stands for the automatic one.
	t.RemindedAt = s.now.UTC().Format(time.RFC3339)
	o.Transfer = &t
	if s.rules.WhatsAppReady && hasWhatsApp(*o) {
		if err := s.payMessage("transfer_reminder", "payment_reminder"); err != nil {
			return err
		}
	}
	s.log("message", fmt.Sprintf("تذكير بالتحويل في طريقه للعميل، ومهلة جديدة %d دقيقة", minutes))
	return nil
}

// stepSwitchCod turns the order to cash on delivery; money already transferred counts as a deposit.
func stepSwitchCod(s *step, _ ActionInput) error {
	o := &s.order
	transferred := MoneySummary(*o).Transferred
	o.PaymentMethod, o.PaymentChannel, o.Transfer = "cod", "كاش", nil
	o.PaymentPlan, o.DepositAmount = "cod", 0
	text := "تحويل طريقة الدفع إلى الدفع عند الاستلام"
	if transferred > 0 {
		o.PaymentPlan, o.DepositAmount = "deposit", transferred
		text += "، والمدفوع " + transferred.Format() + " يُحسب دفعًا جزئيًا"
	}
	s.log("money", text)
	return nil
}

// stepRefund pays back everything the store owes the customer, in one go. Fee is what the
// transfer cost the store; the customer gets the full amount.
func stepRefund(s *step, in ActionInput) error {
	o := &s.order
	amount := RefundDue(*o, s.rules)
	if in.Channel == "" {
		return refuse("اختر طريقة الرد.")
	}
	to := strings.TrimSpace(in.To)
	if to == "" {
		return refuse("اكتب الرقم أو الحساب الذي رُدّ إليه المبلغ.")
	}
	ref := strings.TrimSpace(in.Reference)
	fee := money.FromEGP(in.Fee)
	if amount <= 0 {
		return refuse("لا يوجد مبلغ مستحق للعميل.")
	}
	if fee < 0 {
		return refuse("رسوم الرد لا تكون بالسالب.")
	}
	s.addMoney(MoneyEntry{Kind: "refund", Amount: amount, Fee: fee, Channel: in.Channel, Reference: ref, By: s.actor.Name, Note: "إلى " + to})
	// The amount is capped at what the customer paid, so nothing more can ever be refunded: the
	// cases close now, or they would wait for a refund no step can make.
	if err := markCasesRefunded(s.ctx, s.tx, s.tid, o.ID); err != nil {
		return err
	}
	text := fmt.Sprintf("رُدّ %s للعميل عبر %s إلى %s", amount.Format(), in.Channel, to)
	if ref != "" {
		text += "، رقم العملية " + ref
	}
	if fee > 0 {
		text += "، ورسوم التحويل على المتجر " + fee.Format()
	}
	s.log("money", text)
	return nil
}

func stepCompensation(s *step, in ActionInput) error {
	o := &s.order
	amount := money.FromEGP(in.Amount)
	if amount <= 0 {
		return refuse("اكتب مبلغ التعويض.")
	}
	// The carrier never owes more than its agreed share (or the loss when no share was agreed):
	// recording more, or the same receipt twice, invents money in the reports.
	ref := strings.TrimSpace(in.Reference)
	for _, e := range o.Ledger {
		if e.Kind == "compensation" && ref != "" && e.Reference == ref {
			return refuse("سُجّل تعويض برقم العملية نفسه من قبل.")
		}
	}
	if o.Lost != nil {
		var capAmount money.Piasters
		if o.Lost.CarrierAmount != nil {
			capAmount = *o.Lost.CarrierAmount
		} else if o.Lost.GoodsCost > 0 {
			capAmount = o.Lost.GoodsCost + o.Lost.ShippingCost
		}
		if capAmount > 0 && MoneySummary(*o).Compensation+amount > capAmount {
			return refuse("التعويض أكبر من المستحق على شركة الشحن (%s).", capAmount.Format())
		}
	}
	s.addMoney(MoneyEntry{Kind: "compensation", Amount: amount, Reference: ref, By: s.actor.Name})
	// The lost pieces waiting on the damaged goods page are now compensated.
	if err := claimLostPieces(s.ctx, s.tx, s.tid, o.OrderNumber); err != nil {
		return err
	}
	s.log("money", fmt.Sprintf("وصل تعويض %s من %s", amount.Format(), o.CarrierLabel))
	return nil
}

// startConfirmation starts confirming a new order (after it is created, or once its transfer is
// confirmed). The customer's tier is decided again now (customer_rating) and written in the
// activity log with what it needs: a trusted customer under the call amount is confirmed at once;
// every other customer gets the WhatsApp message (when linked and auto send is on) or waits for the
// merchant. Risky and critical customers also need a call (applyReply), critical ones a deposit
// before processing (stepProcess).
func startConfirmation(s *step) error {
	o := &s.order
	if o.DeliveryStatus != "new" || (o.Confirmation != nil && o.Confirmation.State == "confirmed") {
		return nil
	}
	ms := MoneySummary(*o)
	if ms.PrepaidMissing > 0 {
		return nil
	}
	if ms.Plan == "wallet" || ms.Plan == "deposit" {
		return confirmByPayment(s)
	}
	if err := s.rateCustomer(); err != nil {
		return err
	}
	cs := s.settings
	big := cs.CallAbove != nil && o.Total >= *cs.CallAbove
	callNeeded := big && cs.BigOrders != "whatsapp"
	if o.CustomerTier == customers.TierTrusted && !callNeeded {
		saved := s.actor
		s.actor = Actor{Name: fmt.Sprintf("تأكيد تلقائي، عميل موثوق نسبة استلامه %d%%", o.DeliverySuccessRate)}
		err := stepConfirm(s, ActionInput{Channel: "trusted"})
		s.actor = saved
		var stepErr *StepError
		if err == nil {
			return s.waQueue("reply", "order_confirmed", nil, msglinks.Track, o.OrderNumber)
		}
		if !errors.As(err, &stepErr) {
			return err
		}
		// Not enough stock: the trusted confirmation does not happen; the merchant decides.
	}
	// The merchant chose a call only for these: no message, the order waits for the call.
	if big && cs.BigOrders == "call" {
		s.setConfirmation("call_needed", fmt.Sprintf("قيمة الطلب %s، والطلبات من %s فأكثر تحتاج مكالمة قبل التأكيد.", o.Total.Format(), cs.CallAbove.Format()), nil)
		return nil
	}
	if needsCall(o.CustomerTier) && cs.RiskyCustomers == "call" {
		s.setConfirmation("call_needed", "تقييم العميل «"+customers.TierLabels[o.CustomerTier]+"»، والطلب يحتاج مكالمة قبل التأكيد.", nil)
		return nil
	}
	canWA := s.rules.ConfirmReady && hasWhatsApp(*o)
	if canWA && cs.AutoSend {
		return stepSendConfirmation(s, ActionInput{})
	}
	text := "الطلب بانتظار تأكيدك بالهاتف"
	if canWA {
		text = "الطلب بانتظار إرسال رسالة التأكيد من صفحة الطلب"
	}
	conf := ConfirmationCheck{}
	if o.Confirmation != nil {
		conf = *o.Confirmation
	}
	conf.State, conf.Channel = "manual", "manual"
	conf.AutoOff = !cs.AutoSend // the order shows a tip to turn it on (owner 2026-12-17)
	o.Confirmation = &conf
	s.note("message", text)
	return nil
}

// confirmByPayment: the customer paid what the order asked in advance, and that is the
// confirmation (owner 2026-12-08: one message for a prepaid order, no second request after paying).
// Without enough stock the merchant decides, and the customer gets no "confirmed" message.
func confirmByPayment(s *step) error {
	confirmed := false
	err := tryStep(s, func() error {
		if err := stepConfirm(s, ActionInput{Channel: "transfer"}); err != nil {
			return err
		}
		confirmed = true
		return nil
	}, func(why string) {
		s.setConfirmation("confirm_blocked", "وصل المبلغ المطلوب مقدمًا، وتعذّر تأكيد الطلب: "+why, nil)
	})
	if err != nil || !confirmed {
		return err
	}
	ms := MoneySummary(s.order)
	return s.waQueue("payment_received", "payment_received", map[string]string{
		"paid": ms.Transferred.Format(), "rest": restText(ms.DueOnDelivery),
	}, msglinks.Track, s.order.OrderNumber)
}

// integrationName is the installed app's name for the activity log, same as getIntegrationName.
func integrationName(s *step, id string) string {
	if id == "" {
		return "غير محدد"
	}
	var name string
	if err := s.tx.QueryRow(s.ctx, `SELECT name FROM integrations WHERE tenant_id = $1 AND id = $2`, s.tid, id).Scan(&name); err != nil {
		if n := walletNames[id]; n != "" {
			return n
		}
		return id
	}
	return name
}

// walletNames are the wallets a receipt may come from that are not payment apps of their own.
var walletNames = map[string]string{"etisalat_cash": "اتصالات كاش", "orange_money": "أورانج موني"}

// rateCustomer decides the customer's tier for this order now and logs it with what it needs.
func (s *step) rateCustomer() error {
	o := &s.order
	rated, err := customers.RateWithPlatform(s.ctx, s.tx, s.tid, o.CustomerPhone)
	if err != nil {
		return err
	}
	r, pl := rated.Store, rated.Platform
	o.DeliverySuccessRate, o.CustomerTier, o.CustomerPlatformTier = r.RateOr(100), rated.Tier, pl.Tier
	if _, err := s.tx.Exec(s.ctx, `UPDATE orders SET customer_tier = $3, delivery_success_rate = $4, customer_platform_tier = $5 WHERE tenant_id = $1 AND id = coco_uuid($2)`,
		s.tid, o.ID, rated.Tier, o.DeliverySuccessRate, pl.Tier); err != nil {
		return err
	}
	text := "تقييم العميل: " + customers.TierLabels[rated.Tier]
	if r.Rate != nil {
		text += fmt.Sprintf(" (استلم %d من %d، %d%%)", r.Delivered, r.Delivered+r.Refused, *r.Rate)
	}
	text += "، " + customers.PlatformTierLabels[pl.Tier]
	if pl.Rate != nil {
		text += fmt.Sprintf(" (استلم %d من %d)", pl.Delivered, pl.Delivered+pl.Refused)
	}
	if rated.Tier != r.Tier {
		text += "، وطُبّقت قاعدة المتجر للعميل الخطر على المنصة"
	}
	s.note("message", text+". المطلوب: "+tierAction(rated.Tier, s.settings.RiskyCustomers))
	return nil
}

// needsCall reports a tier that needs a phone call even after the customer confirms on WhatsApp.
// tierAction is what the tier needs before shipping under the store's rule for risky customers,
// same as useTierTexts in the dashboard's customer-tier.ts.
func tierAction(tier, rule string) string {
	switch {
	case tier == customers.TierRisky && rule == "whatsapp":
		return "تأكيد واتساب"
	case tier == customers.TierRisky && rule == "call":
		return "مكالمة"
	case tier == customers.TierCritical && rule == "whatsapp":
		return "تأكيد واتساب + عربون قبل الشحن"
	}
	return customers.TierActions[tier]
}

func needsCall(tier string) bool {
	return tier == customers.TierRisky || tier == customers.TierCritical
}

// stepRequestPrepay records what the merchant agreed with a cash on delivery customer before
// shipping (owner, 2026-12-02): a deposit, or the whole amount, by a transfer method. Either the
// money already arrived (its transaction number, then it is confirmed at once), or the order waits
// for it like any transfer order and the customer gets the payment link. The rest is collected on
// delivery.
func stepRequestPrepay(s *step, in ActionInput) error {
	o := &s.order
	amount := money.FromEGP(in.Amount)
	if amount <= 0 {
		return refuse("اكتب مبلغ العربون.")
	}
	if amount > o.Total {
		return refuse("المبلغ أكبر من إجمالي الطلب (%s).", o.Total.Format())
	}
	channel := strings.TrimSpace(in.Channel)
	var name string
	err := s.tx.QueryRow(s.ctx, `SELECT name FROM integrations WHERE tenant_id = $1 AND id = $2 AND kind = 'payment'
		AND installed AND enabled AND id <> 'cod'`, s.tid, channel).Scan(&name)
	if errors.Is(err, pgx.ErrNoRows) {
		return refuse("اختر طريقة التحويل.")
	}
	if err != nil {
		return err
	}
	sender := strings.TrimSpace(in.SenderPhone)
	if sender != "" && !customers.IsEgyptMobile(sender) {
		return refuse("اكتب الرقم الذي حوّل منه العميل صحيحًا، مثل 01012345678.")
	}
	if in.Arrived && strings.TrimSpace(in.Reference) == "" {
		return refuse("اكتب رقم العملية.")
	}
	prepay, err := LoadPrepay(s.ctx, s.tx, s.tid, channel)
	if err != nil {
		return err
	}
	if amount == o.Total {
		o.PaymentMethod, o.PaymentPlan, o.DepositAmount = "online", "wallet", 0
	} else {
		o.PaymentMethod, o.PaymentPlan, o.DepositAmount = "cod", "deposit", amount
	}
	o.PaymentChannel = name
	o.Transfer = startTransfer(prepay, s.now, channel, amount)
	o.Transfer.SenderPhone = sender
	what := "عربون"
	if amount == o.Total {
		what = "دفع الطلب كاملًا مقدمًا"
	}
	s.log("money", fmt.Sprintf("اتُّفق مع العميل على %s %s عبر %s، والباقي عند الاستلام %s", what, amount.Format(), name, (o.Total-amount).Format()))
	if in.Arrived {
		return stepConfirmTransfer(s, ActionInput{Amount: in.Amount, Reference: in.Reference})
	}
	return sendPaymentLink(s)
}
