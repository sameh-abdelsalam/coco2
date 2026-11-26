package orders

import "testing"

func TestLedgerAndDerivedStatusesParity(t *testing.T) {
	cases := []struct {
		name              string
		order             FullOrder
		wantStatusView    string
		wantPaymentStatus string
		wantNeedsAction   string
	}{
		{
			name:              "new cod order waiting manual confirmation",
			order:             FullOrder{DeliveryStatus: "new", Total: 500, PaymentMethod: "cod", PaymentPlan: "cod"},
			wantStatusView:    "new",
			wantPaymentStatus: "unpaid",
			wantNeedsAction:   "بانتظار تأكيدك",
		},
		{
			name: "new order with confirmation failed",
			order: FullOrder{
				DeliveryStatus: "new", Total: 500, PaymentMethod: "cod", PaymentPlan: "cod",
				Confirmation: &ConfirmationCheck{State: "no_reply", Channel: "whatsapp"},
			},
			wantStatusView:    "confirmation_failed",
			wantPaymentStatus: "unpaid",
			wantNeedsAction:   "لم يرد العميل",
		},
		{
			name: "new wallet order with payment failed",
			order: FullOrder{
				DeliveryStatus: "new", Total: 500, PaymentMethod: "online", PaymentPlan: "wallet",
				Transfer: &TransferCheck{State: "failed", Amount: 500, Channel: "vodafone_cash"},
			},
			wantStatusView:    "payment_failed",
			wantPaymentStatus: "payment_issue",
			wantNeedsAction:   "فشل الدفع من المتجر",
		},
		{
			name: "confirmed auto",
			order: FullOrder{
				DeliveryStatus: "confirmed", ConfirmedBy: "auto", Total: 500, PaymentMethod: "online", PaymentPlan: "wallet",
				Ledger: []MoneyEntry{{Kind: "transfer", Amount: 500}},
			},
			wantStatusView:    "confirmed_auto",
			wantPaymentStatus: "paid",
		},
		{
			name: "delivered with cash held by courier",
			order: FullOrder{
				DeliveryStatus: "delivered", Total: 400, PaymentMethod: "cod", PaymentPlan: "cod",
				Ledger: []MoneyEntry{{Kind: "cod_collected", Amount: 400}},
			},
			wantStatusView:    "delivered",
			wantPaymentStatus: "collected_by_courier",
		},
		{
			name: "delivered and remitted",
			order: FullOrder{
				DeliveryStatus: "delivered", Total: 400, PaymentMethod: "cod", PaymentPlan: "cod",
				Ledger: []MoneyEntry{{Kind: "cod_collected", Amount: 400}, {Kind: "remittance", Amount: 400, Fee: 40}},
			},
			wantStatusView:    "delivered",
			wantPaymentStatus: "paid",
		},
		{
			name: "cancelled auto with refund",
			order: FullOrder{
				DeliveryStatus: "cancelled_before_ship", CancelledBy: "auto", Total: 300, PaymentMethod: "online", PaymentPlan: "wallet",
				Ledger: []MoneyEntry{{Kind: "transfer", Amount: 300}, {Kind: "refund", Amount: 300}},
			},
			wantStatusView:    "cancelled_auto",
			wantPaymentStatus: "refunded",
		},
		{
			name: "deposit paid partially",
			order: FullOrder{
				DeliveryStatus: "confirmed", ConfirmedBy: "manual", Total: 600, PaymentMethod: "cod", PaymentPlan: "deposit", DepositAmount: 100,
				Ledger: []MoneyEntry{{Kind: "transfer", Amount: 100}},
			},
			wantStatusView:    "confirmed_manual",
			wantPaymentStatus: "partially_paid",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := WithDerived(tc.order)
			if got.StatusView != tc.wantStatusView {
				t.Errorf("StatusView = %q, want %q", got.StatusView, tc.wantStatusView)
			}
			if got.PaymentStatus != tc.wantPaymentStatus {
				t.Errorf("PaymentStatus = %q, want %q", got.PaymentStatus, tc.wantPaymentStatus)
			}
			if reason := NeedsActionReason(got, 0); reason != tc.wantNeedsAction {
				t.Errorf("NeedsActionReason = %q, want %q", reason, tc.wantNeedsAction)
			}
		})
	}
}

func TestOrderLifecycleEngine(t *testing.T) {
	actor := Actor{Name: "أحمد"}
	o := WithDerived(FullOrder{
		ID:             "ord_1",
		OrderNumber:    "#ORD-1001",
		DeliveryStatus: "new",
		Total:          500,
		PaymentMethod:  "online",
		PaymentPlan:    "wallet",
		Transfer:       &TransferCheck{State: "awaiting", Amount: 500, Channel: "vodafone_cash"},
	})

	// Confirm is blocked until transfer arrives
	if err := ConfirmOrder(&o, false, "manual", actor, false); err == "" {
		t.Fatal("expected confirm to be blocked before transfer")
	}

	// Confirm transfer -> then confirm -> process -> ship -> deliver
	if err := ConfirmTransfer(&o, 500, "VF-9911", actor); err != "" {
		t.Fatalf("ConfirmTransfer: %s", err)
	}
	if o.PaymentStatus != "paid" {
		t.Fatalf("expected paid, got %s", o.PaymentStatus)
	}
	if err := ConfirmOrder(&o, false, "manual", actor, false); err != "" {
		t.Fatalf("ConfirmOrder: %s", err)
	}
	if err := StartProcessing(&o, actor); err != "" {
		t.Fatalf("StartProcessing: %s", err)
	}
	if err := HandToCourier(&o, "bosta", "بوسطة", "TRK-123", actor); err != "" {
		t.Fatalf("HandToCourier: %s", err)
	}
	if err := MarkDelivered(&o, 0, "", actor); err != "" {
		t.Fatalf("MarkDelivered: %s", err)
	}
	if o.DeliveryStatus != "delivered" || len(o.History) < 5 {
		t.Fatalf("unexpected final state: status=%s history=%d", o.DeliveryStatus, len(o.History))
	}
}
