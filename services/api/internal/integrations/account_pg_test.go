package integrations

import (
	"context"
	"errors"
	"testing"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/auth"
	"coco/services/api/internal/db"
	"coco/services/api/internal/platform/money"
	"coco/services/api/internal/platform/testdb"
)

// Every billing mode charges a shipment the right way, movements are logged, a settings save
// never resets the account, and actions that do not fit the mode are refused.
func TestCarrierAccount(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ca-"+suffix, "المالك", "", "ca-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	egp := money.FromEGP

	charge := func(id string, cost float64) string {
		var text string
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			var err error
			text, _, err = s.Charge(ctx, tx, tid, id, egp(cost))
			return err
		}); err != nil {
			t.Fatal(err)
		}
		return text
	}
	install := func(id string, b ShippingBilling) {
		b.Balance = egp(9999) // ignored: a new install starts empty
		if _, err := s.Install(ctx, tid, id, "shipping", id, IntegrationSettings{Billing: &b}); err != nil {
			t.Fatal(err)
		}
	}
	billing := func(id string) ShippingBilling {
		it, err := s.Get(ctx, tid, id)
		if err != nil {
			t.Fatal(err)
		}
		return *it.Settings.Billing
	}

	// Deposit: shipments come out of it, a top-up brings it back, a save keeps the balance.
	install("dep", ShippingBilling{Mode: ModeDeposit, DepositAmount: egp(1000)})
	if _, err := s.RecordAccount(ctx, tid, "dep", AccountAction{Kind: EntryTopUp, Amount: egp(1000), Channel: "instapay"}, "المالك"); err != nil {
		t.Fatal(err)
	}
	if text := charge("dep", 60); text == "" || billing("dep").Balance != egp(940) {
		t.Fatalf("deposit charge: %q %v", text, billing("dep").Balance)
	}
	// A deleted return gives its trip back.
	if text := charge("dep", -60); text == "" || billing("dep").Balance != egp(1000) {
		t.Fatalf("trip given back: %q %v", text, billing("dep").Balance)
	}
	charge("dep", 60)
	if _, err := s.UpdateSettings(ctx, tid, "dep", true, IntegrationSettings{Billing: &ShippingBilling{Mode: ModeDeposit, DepositAmount: egp(1000), Balance: 0}}); err != nil {
		t.Fatal(err)
	}
	if billing("dep").Balance != egp(940) {
		t.Fatalf("a save reset the balance: %v", billing("dep").Balance)
	}

	// Per shipment, paid later: owed grows, a payment lowers it, paying more than owed is refused.
	install("later", ShippingBilling{Mode: ModePerShipment, PayMethod: "wallet", PayTiming: "later"})
	charge("later", 50)
	charge("later", 70)
	charge("later", 30)
	charge("later", -30)
	if billing("later").Owed != egp(120) {
		t.Fatalf("owed: %v", billing("later").Owed)
	}
	if _, err := s.RecordAccount(ctx, tid, "later", AccountAction{Kind: EntryPay, Amount: egp(200)}, "المالك"); !errors.Is(err, ErrAccount) {
		t.Fatalf("overpay: %v", err)
	}
	if _, err := s.RecordAccount(ctx, tid, "later", AccountAction{Kind: EntryPay, Amount: egp(120), Reference: "TX1"}, "المالك"); err != nil || billing("later").Owed != 0 {
		t.Fatalf("pay: %v %v", err, billing("later").Owed)
	}
	if _, err := s.RecordAccount(ctx, tid, "later", AccountAction{Kind: EntryTopUp, Amount: egp(10)}, "المالك"); !errors.Is(err, ErrAccount) {
		t.Fatalf("top-up on an owed account: %v", err)
	}

	// Per shipment at pickup: logged as paid, nothing owed. Deduct: nothing charged here.
	install("pickup", ShippingBilling{Mode: ModePerShipment, PayMethod: "cash_courier", PayTiming: "at_pickup"})
	if text := charge("pickup", 40); text == "" || billing("pickup").Owed != 0 {
		t.Fatalf("paid at pickup: %q %v", text, billing("pickup").Owed)
	}
	install("ded", ShippingBilling{Mode: ModeDeduct, Settlement: "weekly"})
	if text := charge("ded", 40); text != "" {
		t.Fatalf("deduct charged: %q", text)
	}

	// A correction needs a reason and sets the amount.
	if _, err := s.RecordAccount(ctx, tid, "dep", AccountAction{Kind: EntryAdjust, Amount: egp(900)}, "المالك"); !errors.Is(err, ErrAccount) {
		t.Fatalf("adjust without reason: %v", err)
	}
	if _, err := s.RecordAccount(ctx, tid, "dep", AccountAction{Kind: EntryAdjust, Amount: egp(900), Note: "كشف حساب الشركة"}, "المالك"); err != nil || billing("dep").Balance != egp(900) {
		t.Fatalf("adjust: %v %v", err, billing("dep").Balance)
	}

	entries, err := s.Account(ctx, tid, "dep", 10)
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != 5 || entries[0].Kind != EntryAdjust || entries[0].Amount != egp(-40) || entries[0].After != egp(900) || entries[4].Kind != EntryTopUp {
		t.Fatalf("entries: %+v", entries)
	}
	if got, _ := s.Account(ctx, tid, "pickup", 10); len(got) != 1 || got[0].Kind != EntryPaid || got[0].Channel != "cash_courier" {
		t.Fatalf("paid entry: %+v", got)
	}
}

func TestBillingValidate(t *testing.T) {
	cases := map[string]ShippingBilling{
		"mode":          {Mode: "x"},
		"payMethod":     {Mode: ModePerShipment, PayTiming: "later"},
		"payTiming":     {Mode: ModePerShipment, PayMethod: "wallet"},
		"depositAmount": {Mode: ModeDeposit},
		"settleDays":    {Mode: ModeDeduct, Settlement: "every_days", SettleDays: 0},
	}
	for field, b := range cases {
		if _, ok := b.Validate()[field]; !ok {
			t.Fatalf("%s not reported for %+v", field, b)
		}
	}
	if errs := (ShippingBilling{Mode: ModeDeduct}).Validate(); len(errs) != 0 {
		t.Fatalf("plain deduct: %v", errs)
	}
}

// A merchant adds several companies; a governorate another enabled company serves is refused,
// and a company with orders on their way cannot be deleted.
func TestCompaniesOneMethodPerGovernorate(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "co-"+suffix, "المالك", "", "co-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	price := money.FromEGP(60)
	rates := func(govs ...string) map[string]GovernorateRate {
		m := map[string]GovernorateRate{}
		for _, g := range govs {
			m[g] = GovernorateRate{Ships: true, ShippingPrices: ShippingPrices{Price: &price}}
		}
		return m
	}

	a, err := s.AddCompany(ctx, tid, "سريع للشحن")
	if err != nil || a.Number == "" || !IsCompany(a.ID) {
		t.Fatalf("add a: %+v %v", a, err)
	}
	b, err := s.AddCompany(ctx, tid, "الأمان")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateSettings(ctx, tid, a.ID, true, IntegrationSettings{CompanyName: "سريع للشحن", Rates: rates("القاهرة", "الجيزة")}); err != nil {
		t.Fatal(err)
	}
	_, err = s.UpdateSettings(ctx, tid, b.ID, true, IntegrationSettings{CompanyName: "الأمان", Rates: rates("الجيزة", "أسوان")})
	var cov *CoverageError
	if !errors.As(err, &cov) || cov.Taken["الجيزة"] != "سريع للشحن" || len(cov.Taken) != 1 {
		t.Fatalf("overlap not refused: %v", err)
	}
	// Stopped, the second company may keep its prices; renamed, its name follows the company name.
	got, err := s.UpdateSettings(ctx, tid, b.ID, false, IntegrationSettings{CompanyName: "الأمان للشحن", Rates: rates("الجيزة", "أسوان")})
	if err != nil || got.Name != "الأمان للشحن" {
		t.Fatalf("stopped save: %+v %v", got, err)
	}
	// The card switch changes only on/off: the stored prices stay, and turning it on still checks coverage.
	if off, err := s.SetEnabled(ctx, tid, a.ID, false); err != nil || off.Enabled || len(off.Settings.Rates) == 0 || off.Name != "سريع للشحن" {
		t.Fatalf("switch off: %+v %v", off, err)
	}
	if _, err := s.SetEnabled(ctx, tid, a.ID, true); err != nil {
		t.Fatalf("switch on: %v", err)
	}
	apps, _ := s.List(ctx, tid, "shipping")
	if m := ServingMethod(apps, "الجيزة"); m == nil || m.ID != a.ID {
		t.Fatalf("الجيزة served by %+v", m)
	}
	if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
		_, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, carrier, delivery_status)
			VALUES ($1, 'OR-T1', '2026-11-29', 'عميل', '01012345678', $2, 'shipped')`, tid, a.ID)
		return err
	}); err != nil {
		t.Fatal(err)
	}
	if open, err := s.DeleteCompany(ctx, tid, a.ID); !errors.Is(err, ErrOpenShipments) || open != 1 {
		t.Fatalf("delete with open shipments: %d %v", open, err)
	}
	if _, err := s.DeleteCompany(ctx, tid, b.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.DeleteCompany(ctx, tid, "own_couriers"); !errors.Is(err, ErrNotFound) {
		t.Fatalf("couriers are not a company: %v", err)
	}
	// A hand-made install cannot bypass the one-method-per-governorate rule: a shipping install
	// that would serve a governorate an enabled method already serves is refused like a settings
	// save, and installing an existing id with the other kind is not found.
	_, err = s.Install(ctx, tid, "co_x", "shipping", "ثاني", IntegrationSettings{Rates: rates("الجيزة")})
	if !errors.As(err, &cov) || len(cov.Taken) != 1 || cov.Taken["الجيزة"] != "سريع للشحن" {
		t.Fatalf("install overlap not refused: %v", err)
	}
	if _, err := s.Install(ctx, tid, "co_x", "shipping", "ثاني", IntegrationSettings{}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Install(ctx, tid, "co_x", "payment", "ثاني", IntegrationSettings{}); !errors.Is(err, ErrNotFound) {
		t.Fatalf("install with the other kind: %v", err)
	}
}

// A company account holding money is never lost (owner, 2026-12-01): its payment mode cannot change,
// and the company can be neither deleted nor uninstalled, until the account is settled.
func TestOpenAccountIsKept(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ok-"+suffix, "المالك", "", "ok-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	co, err := s.AddCompany(ctx, tid, "شركة")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateSettings(ctx, tid, co.ID, true, IntegrationSettings{Billing: &ShippingBilling{Mode: ModePrepaid}}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RecordAccount(ctx, tid, co.ID, AccountAction{Kind: EntryTopUp, Amount: 50000}, "المالك"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.UpdateSettings(ctx, tid, co.ID, true, IntegrationSettings{Billing: &ShippingBilling{Mode: ModeInvoice}}); !errors.Is(err, ErrAccountOpen) {
		t.Fatalf("mode change with a balance: %v", err)
	}
	if _, err := s.Install(ctx, tid, co.ID, "shipping", "شركة", IntegrationSettings{Billing: &ShippingBilling{Mode: ModeInvoice}}); !errors.Is(err, ErrAccountOpen) {
		t.Fatalf("reinstall mode change with a balance: %v", err)
	}
	if _, err := s.DeleteCompany(ctx, tid, co.ID); !errors.Is(err, ErrAccountOpen) {
		t.Fatalf("delete with a balance: %v", err)
	}
	if _, err := s.Uninstall(ctx, tid, co.ID); !errors.Is(err, ErrAccountOpen) {
		t.Fatalf("uninstall with a balance: %v", err)
	}
	got, err := s.Get(ctx, tid, co.ID)
	if err != nil || !got.Installed || got.Settings.Billing == nil || got.Settings.Billing.Balance != 50000 {
		t.Fatalf("a refused uninstall changed the company: %+v %v", got, err)
	}
	// A settings save that omits billing keeps the open account too.
	if _, err := s.UpdateSettings(ctx, tid, co.ID, true, IntegrationSettings{CompanyName: "شركة الشحن"}); err != nil {
		t.Fatal(err)
	}
	got, err = s.Get(ctx, tid, co.ID)
	if err != nil || got.Settings.Billing == nil || got.Settings.Billing.Mode != ModePrepaid || got.Settings.Billing.Balance != 50000 {
		t.Fatalf("a save without billing lost the open account: %+v %v", got, err)
	}
	// The card switch, off and on, never touches the money.
	for _, on := range []bool{false, true} {
		if _, err := s.SetEnabled(ctx, tid, co.ID, on); err != nil {
			t.Fatal(err)
		}
	}
	if got, err = s.Get(ctx, tid, co.ID); err != nil || got.Settings.Billing == nil || got.Settings.Billing.Balance != 50000 {
		t.Fatalf("the switch changed the balance: %+v %v", got.Settings.Billing, err)
	}
	// Settled to zero, everything is closed: now it can be uninstalled.
	if _, err := s.RecordAccount(ctx, tid, co.ID, AccountAction{Kind: EntryAdjust, Amount: 0, Note: "تسوية"}, "المالك"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Uninstall(ctx, tid, co.ID); err != nil {
		t.Fatalf("uninstall after settling: %v", err)
	}
}

// CoCo Pay's channels are not removed while any order waits for a transfer; once none does, both go
// and the order that was paid stays as it is.
func TestUninstallTransferChannel(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "ut-"+suffix, "المالك", "", "ut-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	tid := u.TenantID
	s := NewPGStore(pool)
	for _, id := range []string{"vodafone_cash", "instapay"} {
		if _, err := s.Install(ctx, tid, id, "payment", id, IntegrationSettings{Accounts: []string{"01012345678"}}); err != nil {
			t.Fatal(err)
		}
	}
	state := func(state string) {
		t.Helper()
		if err := db.WithTenantTx(ctx, pool, tid, func(tx pgx.Tx) error {
			_, err := tx.Exec(ctx, `INSERT INTO orders (tenant_id, order_number, order_date, customer_name, customer_phone, transfer)
				VALUES ($1, 'OR-T1', '2026-12-26', 'عميل', '01012345678', jsonb_build_object('state', $2::text, 'channel', 'vodafone_cash'))
				ON CONFLICT (tenant_id, order_number) DO UPDATE SET transfer = EXCLUDED.transfer`, tid, state)
			return err
		}); err != nil {
			t.Fatal(err)
		}
	}
	for _, waiting := range []string{"awaiting", "checking", "failed"} {
		state(waiting)
		for _, id := range []string{"vodafone_cash", "instapay"} {
			if it, err := s.Get(ctx, tid, id); err != nil || !it.Installed {
				t.Fatal(it, err)
			}
			if open, err := s.Uninstall(ctx, tid, id); !errors.Is(err, ErrOpenTransfers) || open != 1 {
				t.Fatalf("%s removed while an order is %s: %d %v", id, waiting, open, err)
			}
		}
	}
	state("confirmed")
	for _, id := range []string{"vodafone_cash", "instapay"} {
		if _, err := s.Uninstall(ctx, tid, id); err != nil {
			t.Fatal(err)
		}
		if it, err := s.InstallAs(ctx, tid, id, "payment", id, false, IntegrationSettings{}); err != nil || !it.Installed || it.Enabled {
			t.Fatalf("%s installed off: %+v %v", id, it, err)
		}
		if _, err := s.Uninstall(ctx, tid, id); err != nil {
			t.Fatal(err)
		}
		if it, err := s.Get(ctx, tid, id); err != nil || it.Installed || it.Enabled || len(it.Settings.Accounts) != 0 {
			t.Fatalf("%s after removal: %+v %v", id, it, err)
		}
	}
}

// A new store has cash on delivery on, its fee can change, and nothing turns it off.
func TestCashOnDeliveryAlwaysOn(t *testing.T) {
	pool := testdb.Open(t)
	ctx := context.Background()
	suffix := uuid.NewString()[:8]
	u, err := auth.NewPGStore(pool).RegisterTenantAndOwner(ctx, "متجر "+suffix, "cod-"+suffix, "المالك", "", "cod-"+suffix+"@example.com", "hash")
	if err != nil {
		t.Fatal(err)
	}
	s := NewPGStore(pool)
	if _, err := s.UpdateSettings(ctx, u.TenantID, "cod", true, IntegrationSettings{ExtraFee: 1000}); err != nil {
		t.Fatal(err)
	}
	if _, err := s.SetEnabled(ctx, u.TenantID, "cod", false); !errors.Is(err, ErrAlwaysOn) {
		t.Fatalf("turned off: %v", err)
	}
	if _, err := s.InstallAs(ctx, u.TenantID, "cod", "payment", "x", false, IntegrationSettings{}); !errors.Is(err, ErrAlwaysOn) {
		t.Fatalf("installed off: %v", err)
	}
	if _, err := s.Uninstall(ctx, u.TenantID, "cod"); !errors.Is(err, ErrAlwaysOn) {
		t.Fatalf("removed: %v", err)
	}
	if it, err := s.Get(ctx, u.TenantID, "cod"); err != nil || !it.Installed || !it.Enabled || it.Settings.ExtraFee != 1000 {
		t.Fatalf("cash on delivery is %+v, %v", it, err)
	}
}
