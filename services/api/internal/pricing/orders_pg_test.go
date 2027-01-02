package pricing

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/catalog"
	"coco/services/api/internal/db"
	"coco/services/api/internal/discounts"
	"coco/services/api/internal/integrations"
	"coco/services/api/internal/orders"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

type transfer = orders.TransferInput

// A dashboard order is priced by the server from the store's own data: catalog prices, the shipping
// method's price and cash fee, the wallet's discount and fee, the discount code, the deposit rule
// and what the customer owes from an earlier return. Amounts sent by the browser are ignored, an
// edit keeps the prices already agreed, and a missing product or method is refused.
func TestDashboardOrderPricedOnServer(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "pr-"+suffix, "المالك", "", "pr-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID

	apps := integrations.NewPGStore(pool)
	if _, err := apps.Install(ctx, tid, "cod", "payment", "الدفع عند الاستلام", integrations.IntegrationSettings{}); err != nil {
		t.Fatal(err)
	}
	if _, err := apps.Install(ctx, tid, "vodafone-cash", "payment", "فودافون كاش", integrations.IntegrationSettings{
		ExtraFee: 500, Accounts: []string{"01012345678"}, Prepay: &orders.PrepaySettings{Full: orders.PrepayOption{On: true, DiscountPercent: 10}, Shipping: orders.PrepayOption{On: true}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := apps.Install(ctx, tid, "own", "shipping", "مناديب المتجر", integrations.IntegrationSettings{
		Rates: map[string]integrations.GovernorateRate{"القاهرة": {Ships: true, ShippingPrices: integrations.ShippingPrices{Price: ptr(6000)}}}}); err != nil {
		t.Fatal(err)
	}
	// The cash on delivery fee lives on the cash on delivery app (2026-12-02).
	if _, err := apps.Install(ctx, tid, CODMethod, "payment", "الدفع عند الاستلام", integrations.IntegrationSettings{ExtraFee: 1000}); err != nil {
		t.Fatal(err)
	}
	name := "عباية " + suffix
	if _, err := catalog.NewPGStore(pool).CreateProduct(ctx, tid, catalog.Product{Name: name, Code: "AB-" + suffix, Category: catalog.Uncategorized,
		Status: "published", Variants: []catalog.ProductVariant{{Name: "أسود", SKU: "AB-BK-" + suffix, Price: 50000, Stock: 10}, {Name: "كحلي", SKU: "AB-NV-" + suffix, Price: 55000, Stock: 10}}}); err != nil {
		t.Fatal(err)
	}
	if _, err := discounts.NewPGStore(pool).Create(ctx, tid, discounts.Discount{Code: "SAVE10", Type: "percent", Value: 1000 /* 10%, in hundredths */, Active: true}); err != nil {
		t.Fatal(err)
	}
	phone := "01112345678"
	// An earlier return left the customer owing 40 (paid 0, share 40), carried to their next order.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO return_cases (number, tenant_id, type, order_number, customer_name, customer_phone,
			governorate, fault_by, reason, shipping_cost_piasters, customer_share_piasters, paid_by_customer_piasters,
			surcharge_piasters, status, money_status, case_date, notes, return_tracking, carried_to_order, received)
			VALUES ('', $1, 'refusal', 'OR-1', 'سارة', $2, 'القاهرة', 'customer', 'رفض', 4000, 4000, 0, 0, 'closed',
			'carried_forward', '2026-11-29', '', '', '', true)`, tid, phone)
		return err
	}); err != nil {
		t.Fatal(err)
	}

	pricer := NewOrderPricer()
	store := orders.NewStore(pool)
	store.SetPricer(pricer)
	quote := func(req orders.CreateRequest) OrderQuote {
		t.Helper()
		var q OrderQuote
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var err error
			q, err = pricer.QuoteInTx(ctx, tx, tid, req)
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return q
	}
	base := orders.CreateRequest{CustomerName: "سارة", CustomerPhone: phone, CustomerGovernorate: "القاهرة", CustomerAddress: "مدينة نصر",
		Items: []orders.OrderItem{{Name: name, Variant: "كحلي", Quantity: 2, UnitPrice: 1}}, PaymentPlan: "cod"}

	// Cash on delivery: 2 x 550 + shipping 60 + cash fee 10; the owed 40 is shown but not added.
	q := quote(base)
	if len(q.Errors) != 0 || q.Items[0].UnitPrice != 55000 || q.Totals.Total != 117000 || q.Owed != 4000 || len(q.OwedOrders) != 1 || q.OwedOrders[0] != "OR-1" ||
		q.Carrier != "own" || q.CarrierLabel != "مناديب المتجر" || q.PaymentChannel != "الدفع عند الاستلام" {
		t.Fatalf("cod quote: %+v", q)
	}

	// Full transfer with a code: 1100 - 10% code (110) - 10% wallet (110) + 60 + fee 5, plus the owed 40.
	w := base
	w.PaymentPlan, w.Transfer, w.DiscountCode, w.AddCarried = "wallet", &transfer{Channel: "vodafone-cash"}, "save10", true
	q = quote(w)
	if len(q.Errors) != 0 || q.Totals.CodeDiscount != 11000 || q.Totals.PrepaidDiscount != 11000 || q.Totals.CodFee != 0 ||
		q.Totals.Total != 98500 || q.Totals.PayNow != 98500 || q.PaymentChannel != "فودافون كاش" {
		t.Fatalf("wallet quote: %+v", q.Totals)
	}

	// Saving ignores every amount the browser sent and stores the server's.
	w.Total, w.ShippingFee, w.PreviousDue, w.DepositAmount = 1, 0, 0, 0
	v, err := store.CreateFromDashboard(ctx, tid, w, "المالك")
	if err == nil && (v.Pricing == nil || v.Pricing.PrepaidDiscount != 11000 || v.Pricing.ExtraFee != 500 || v.Pricing.CodeDiscount != 11000 || v.Pricing.Total != v.Total) {
		t.Fatalf("saved pricing: %+v", v.Pricing)
	}
	if err != nil {
		t.Fatalf("create: %v", err)
	}
	if v.Total != 98500 || v.ShippingFee != 6000 || v.PreviousDue != 4000 || v.CodeDiscount != 11000 || v.DiscountCode != "SAVE10" ||
		v.Items[0].UnitPrice != 55000 || v.PaymentPlan != "wallet" || v.Transfer == nil || v.Transfer.Amount != 98500 {
		t.Fatalf("saved order: total %v ship %v due %v code %v %s price %v plan %s transfer %+v",
			v.Total, v.ShippingFee, v.PreviousDue, v.CodeDiscount, v.DiscountCode, v.Items[0].UnitPrice, v.PaymentPlan, v.Transfer)
	}
	// The carried case is linked to the new order, so it is not added twice.
	if q := quote(base); q.Owed != 0 {
		t.Fatalf("owed after it was carried: %v", q.Owed)
	}
	// Cancelled before it collected anything, the 40 is owed again; reopened, the order takes it back.
	owner := orders.Actor{Name: "المالك", Member: true}
	if _, err := store.RunAction(ctx, tid, v.ID, "cancel", orders.ActionInput{Reason: "العميل ألغى"}, owner); err != nil {
		t.Fatal(err)
	}
	if q := quote(base); q.Owed != 4000 {
		t.Fatalf("owed after the cancel: %v", q.Owed)
	}
	used := func() (n int) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			return tx.QueryRow(ctx, `SELECT used FROM discounts WHERE tenant_id = $1 AND code = 'SAVE10'`, tid).Scan(&n)
		}); err != nil {
			t.Fatal(err)
		}
		return n
	}
	if n := used(); n != 0 {
		t.Fatalf("the cancelled order still uses the code: %d", n)
	}
	r, err := store.RunAction(ctx, tid, v.ID, "reopen", orders.ActionInput{Reason: "رجع العميل"}, owner)
	if err != nil || r.PreviousDue != 4000 || r.Total != 98500 || quote(base).Owed != 0 || used() != 1 {
		t.Fatalf("reopened: due %v total %v %v", r.PreviousDue, r.Total, err)
	}

	// A typed shipping price and a typed deposit are the merchant's to choose.
	d := base
	d.PaymentPlan, d.Transfer, d.ShippingManual, d.ShippingFee, d.DepositAmount = "deposit", &transfer{Channel: "vodafone-cash"}, true, 2000, 30000
	q = quote(d)
	if len(q.Errors) != 0 || q.Totals.Shipping != 2000 || q.Totals.PayNow != 30000 || q.Totals.Plan != "deposit" {
		t.Fatalf("deposit quote: %+v %v", q.Totals, q.Errors)
	}

	// Refused: a product the store does not have, a method it did not install, an unknown code,
	// a deposit as large as the order.
	bad := base
	bad.Items = []orders.OrderItem{{Name: "غير موجود", Quantity: 1}}
	bad.PaymentPlan, bad.Transfer, bad.DiscountCode = "wallet", &transfer{Channel: "instapay"}, "NOPE"
	q = quote(bad)
	if q.Errors["products"] == "" || q.Errors["method"] == "" || q.Errors["coupon"] == "" {
		t.Fatalf("refusals: %v", q.Errors)
	}
	d.DepositAmount = 999999
	_, err = store.CreateFromDashboard(ctx, tid, d, "المالك")
	var ve *orders.ValidationError
	if !errors.As(err, &ve) || ve.Fields["deposit"] == "" {
		t.Fatalf("deposit over the total: %v", err)
	}
	outside := base
	outside.CustomerGovernorate = "أسوان"
	// The store's couriers serve every governorate, but have no price for this one.
	if q := quote(outside); q.Errors["shipping"] == "" {
		t.Fatalf("no price for the governorate: %v", q.Errors)
	}

	// An imported file keeps its own piece prices, and the product must still exist.
	imported := base
	imported.ItemPricesManual = true
	imported.Items = []orders.OrderItem{{Name: name, Variant: "أسود", Quantity: 2, UnitPrice: 30000}}
	if q := quote(imported); len(q.Errors) != 0 || q.Totals.Products != 60000 || q.Items[0].VariantID == "" {
		t.Fatalf("imported prices: %+v %v", q.Totals, q.Errors)
	}

	// Editing: an unchanged line keeps the price it was saved with even after the catalog changes;
	// a new line takes today's catalog price, whatever the browser sent.
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE product_variants SET price_piasters = 60000 WHERE tenant_id = $1 AND name = 'كحلي'`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	edited, err := store.Update(ctx, tid, v.ID, orders.UpdateRequest{CustomerName: "سارة", CustomerPhone: phone, CustomerGovernorate: "القاهرة",
		CustomerAddress: "مدينة نصر", ShippingFee: 6000, Items: []orders.OrderItem{
			{Name: name, Variant: "كحلي", Quantity: 2, UnitPrice: 1},
			{Name: name, Variant: "أسود", Quantity: 1, UnitPrice: 1},
		}}, "المالك")
	if err != nil {
		t.Fatalf("edit: %v", err)
	}
	if edited.Items[0].UnitPrice != 55000 || edited.Items[1].UnitPrice != 50000 {
		t.Fatalf("edit prices: %+v", edited.Items)
	}
	// The percent code follows the products (owner, 2026-12-25); the other agreed amounts stay (the transfer discount, the payment
	// fee): products 1600 - 10% code 160 - transfer discount 110 + shipping 60 + payment fee 5 + the
	// earlier due 40.
	if want := money.Piasters(160000 - 16000 - 11000 + 6000 + 500 + 4000); edited.Total != want {
		t.Fatalf("edit total %v, want %v", edited.Total, want)
	}
	if p := edited.Pricing; p == nil || p.Products != 160000 || p.CodeDiscount != 16000 || p.PrepaidDiscount != 11000 || p.ExtraFee != 500 || p.Total != edited.Total {
		t.Fatalf("edit pricing: %+v", p)
	}

	// Paid by hand while the order was cancelled: the reopened order must not collect it twice.
	if _, err := store.RunAction(ctx, tid, v.ID, "cancel", orders.ActionInput{Reason: "العميل ألغى"}, owner); err != nil {
		t.Fatal(err)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `UPDATE return_cases SET money_status = 'collected' WHERE tenant_id = $1`, tid)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	r, err = store.RunAction(ctx, tid, v.ID, "reopen", orders.ActionInput{Reason: "رجع العميل"}, owner)
	if err != nil || r.PreviousDue != 0 || r.Total != 139500 || r.Pricing.Total != 139500 {
		t.Fatalf("reopened after it was paid: due %v total %v %v", r.PreviousDue, r.Total, err)
	}

	carry := func(status string) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `UPDATE return_cases SET money_status = $2, carried_to_order = '' WHERE tenant_id = $1`, tid, status)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	step := func(id, action string, in orders.ActionInput) orders.OrderView {
		t.Helper()
		o, err := store.RunAction(ctx, tid, id, action, in, owner)
		if err != nil {
			t.Fatalf("%s: %v", action, err)
		}
		return o
	}

	// Lost and sent again: the 40 moves to the new order, collected once.
	carry("carried_forward")
	cash := base
	cash.AddCarried = true
	lost, err := store.CreateFromDashboard(ctx, tid, cash, "المالك")
	if err != nil || lost.PreviousDue != 4000 {
		t.Fatalf("cash order with the due: %v %v", lost.PreviousDue, err)
	}
	step(lost.ID, "confirm", orders.ActionInput{})
	step(lost.ID, "process", orders.ActionInput{})
	step(lost.ID, "ship", orders.ActionInput{Carrier: "own"})
	step(lost.ID, "lost", orders.ActionInput{Kind: "lost", Bearer: "store", Resolution: "resend"})
	if q := quote(base); q.Owed != 0 {
		t.Fatalf("owed after the loss: %v", q.Owed)
	}
	again, err := store.ResendLost(ctx, tid, lost.ID, owner)
	if err != nil || again.PreviousDue != 4000 || again.Total != lost.Total || quote(base).Owed != 0 {
		t.Fatalf("sent again: due %v total %v, want %v: %v", again.PreviousDue, again.Total, lost.Total, err)
	}

	// Lost with nothing decided: the 40 is owed again, and another order may take it.
	step(again.ID, "process", orders.ActionInput{})
	step(again.ID, "ship", orders.ActionInput{Carrier: "own"})
	step(again.ID, "lost", orders.ActionInput{Kind: "lost", Bearer: "store"})
	if q := quote(base); q.Owed != 4000 {
		t.Fatalf("owed after an undecided loss: %v", q.Owed)
	}
	carry("collected")
	if third, err := store.ResendLost(ctx, tid, again.ID, owner); err != nil || third.PreviousDue != 0 || third.Total != lost.Total-4000 {
		t.Fatalf("sent again without the due: due %v total %v %v", third.PreviousDue, third.Total, err)
	}

	// Paid in full, cancelled, and the 40 settled meanwhile: reopening would leave the customer
	// overpaid with no refund due, so the refund comes first.
	carry("carried_forward")
	w.DiscountCode = ""
	paid, err := store.CreateFromDashboard(ctx, tid, w, "المالك")
	if err != nil || paid.PreviousDue != 4000 {
		t.Fatalf("wallet order with the due: %v %v", paid.PreviousDue, err)
	}
	step(paid.ID, "confirm_transfer", orders.ActionInput{Reference: "TX-" + suffix, Amount: float64(paid.Total) / 100})
	step(paid.ID, "cancel", orders.ActionInput{Reason: "العميل ألغى"})
	carry("collected")
	var se *orders.StepError
	if _, err := store.RunAction(ctx, tid, paid.ID, "reopen", orders.ActionInput{Reason: "رجع العميل"}, owner); !errors.As(err, &se) {
		t.Fatalf("reopened overpaid: %v", err)
	}
	carry("carried_forward")
	if o := step(paid.ID, "reopen", orders.ActionInput{Reason: "رجع العميل"}); o.PreviousDue != 4000 || o.Total != paid.Total {
		t.Fatalf("reopened paid order: due %v total %v", o.PreviousDue, o.Total)
	}

	// Refused with the whole payment kept: the 40 was inside it, so it is not owed again.
	if o, err := store.Get(ctx, tid, paid.ID); err != nil {
		t.Fatal(err)
	} else if o.DeliveryStatus == "new" {
		step(paid.ID, "confirm", orders.ActionInput{})
	}
	step(paid.ID, "process", orders.ActionInput{})
	step(paid.ID, "ship", orders.ActionInput{Carrier: "own"})
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		return store.ApplyReturnCase(ctx, tx, tid, paid.ID, "refusal", true, owner)
	}); err != nil {
		t.Fatal(err)
	}
	if q := quote(base); q.Owed != 0 {
		t.Fatalf("owed after the payment was kept: %v", q.Owed)
	}
}
