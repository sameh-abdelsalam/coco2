package orders

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"koko/services/api/internal/platform/money"
)

// Money steps, same as the money section of engine.ts.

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
	if amount > missing {
		return refuse("المبلغ أكبر من المطلوب (%s).", missing.Format())
	}
	for _, e := range o.Ledger {
		if e.Reference == ref {
			return refuse("رقم العملية هذا مسجّل من قبل.")
		}
	}
	channel := ""
	if o.Transfer != nil {
		channel = o.Transfer.Channel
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
	minutes := s.settings.TransferTimeoutMinutes
	t := *o.Transfer
	t.State, t.FailReason = "awaiting", ""
	t.Deadline = s.now.Add(time.Duration(minutes) * time.Minute).UTC().Format(time.RFC3339)
	o.Transfer = &t
	if s.rules.WhatsAppReady && hasWhatsApp(*o) {
		link, err := payLink(s.ctx, s.tx, s.tid, o.ID)
		if err != nil {
			return err
		}
		if err := s.enqueue("transfer_reminder", transferReminderText(*o, MoneySummary(*o).PrepaidMissing.Format(), link)); err != nil {
			return err
		}
	}
	s.log("message", fmt.Sprintf("أُرسل تذكير بالتحويل للعميل، ومهلة جديدة %d دقيقة", minutes))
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
	s.addMoney(MoneyEntry{Kind: "refund", Amount: amount, Fee: fee, Channel: in.Channel, Reference: ref, By: s.actor.Name, Note: "إلى " + to})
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
	s.addMoney(MoneyEntry{Kind: "compensation", Amount: amount, Reference: strings.TrimSpace(in.Reference), By: s.actor.Name})
	// The lost pieces waiting on the damaged goods page are now compensated.
	if err := claimLostPieces(s.ctx, s.tx, s.tid, o.OrderNumber); err != nil {
		return err
	}
	s.log("money", fmt.Sprintf("وصل تعويض %s من %s", amount.Format(), o.CarrierLabel))
	return nil
}

// startConfirmation starts confirming a new order (after it is created, or once its transfer is
// confirmed), same as startConfirmation in confirmation.ts: a trusted customer under the call
// amount is confirmed at once; otherwise the WhatsApp message goes out (when linked and auto send is
// on) or the order waits for the merchant.
func startConfirmation(s *step) error {
	o := &s.order
	if o.DeliveryStatus != "new" || (o.Confirmation != nil && o.Confirmation.State == "confirmed") {
		return nil
	}
	if MoneySummary(*o).PrepaidMissing > 0 {
		return nil
	}
	cs := s.settings
	callNeeded := cs.CallAbove != nil && o.Total >= *cs.CallAbove
	if cs.TrustedRate != nil && o.DeliverySuccessRate >= *cs.TrustedRate && !callNeeded {
		saved := s.actor
		s.actor = Actor{Name: fmt.Sprintf("تأكيد تلقائي، نسبة استلام العميل %d%%", o.DeliverySuccessRate)}
		err := stepConfirm(s, ActionInput{Channel: "trusted"})
		s.actor = saved
		var stepErr *StepError
		if err == nil {
			return nil
		}
		if !errors.As(err, &stepErr) {
			return err
		}
		// Not enough stock: the trusted confirmation does not happen; the merchant decides.
	}
	canWA := s.rules.WhatsAppReady && hasWhatsApp(*o)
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
	o.Confirmation = &conf
	s.note("message", text)
	return nil
}

// integrationName is the installed app's name for the activity log, same as getIntegrationName.
func integrationName(s *step, id string) string {
	if id == "" {
		return "غير محدد"
	}
	var name string
	if err := s.tx.QueryRow(s.ctx, `SELECT name FROM integrations WHERE tenant_id = $1 AND id = $2`, s.tid, id).Scan(&name); err != nil {
		return id
	}
	return name
}
