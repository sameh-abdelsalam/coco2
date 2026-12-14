package carriers

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"strings"
	"testing"

	"github.com/google/uuid"

	"coco/services/api/internal/platform/money"
)

// stub is a fake company: webhooks=true plays a webhook company, false a polling-only one.
type stub struct {
	id       string
	webhooks bool
	status   map[string]Status
	picked   map[string]bool
}

func newStub(id string, webhooks bool) *stub {
	return &stub{id: id, webhooks: webhooks, status: map[string]Status{}, picked: map[string]bool{}}
}

func (s *stub) ID() string   { return s.id }
func (s *stub) Name() string { return s.id }
func (s *stub) Capabilities() Capabilities {
	return Capabilities{Webhooks: s.webhooks, Cancel: true, CancelNote: "قبل استلام المندوب فقط", Labels: true,
		CredentialField: []Field{{Key: "apiKey", Label: "مفتاح الربط", Secret: true}}}
}
func (s *stub) Check(_ context.Context, c Credentials, _ string) error {
	if c["apiKey"] != "good" {
		return ErrReconnect
	}
	return nil
}
func (s *stub) Create(_ context.Context, _ Credentials, _ string, r ShipmentRequest) (Shipment, error) {
	if r.ReceiverPhone == "" {
		return Shipment{}, ErrRejected
	}
	t := "T-" + r.OrderNumber
	s.status[t] = Created
	raw, _ := json.Marshal(map[string]any{"tracking": t, "cod": float64(r.COD) / 100})
	return Shipment{TrackingNumber: t, Status: Created, Raw: raw, COD: r.COD, Label: []byte("%PDF"), LabelFormat: "pdf"}, nil
}
func (s *stub) Get(_ context.Context, _ Credentials, _, t string) (Shipment, error) {
	return Shipment{TrackingNumber: t, Status: s.status[t]}, nil
}
func (s *stub) Cancel(_ context.Context, _ Credentials, _, t string) error {
	if s.picked[t] {
		return ErrRejected
	}
	s.status[t] = Cancelled
	return nil
}
func (s *stub) Label(context.Context, Credentials, string, []string) ([]byte, string, error) {
	return []byte("%PDF"), "pdf", nil
}
func (s *stub) Quote(context.Context, Credentials, string, ShipmentRequest) (Quote, error) {
	return Quote{Shipping: 5000, Estimated: !s.webhooks}, nil
}

func TestStubCarriersLifecycle(t *testing.T) {
	ctx := context.Background()
	reg := NewRegistry(newStub("hooky", true), newStub("polly", false))
	if len(reg.All()) != 2 {
		t.Fatal("registry")
	}
	for _, c := range reg.All() {
		creds := Credentials{"apiKey": "good"}
		if err := c.Check(ctx, Credentials{"apiKey": "bad"}, "test"); !errors.Is(err, ErrReconnect) {
			t.Fatalf("%s bad creds = %v", c.ID(), err)
		}
		if _, err := c.Create(ctx, creds, "test", ShipmentRequest{OrderNumber: "OR-1"}); !errors.Is(err, ErrRejected) || Retryable(err) {
			t.Fatalf("%s rejected create must not retry: %v", c.ID(), err)
		}
		sh, err := c.Create(ctx, creds, "test", ShipmentRequest{OrderNumber: "OR-1", ReceiverPhone: "01000000000", COD: Piasters(1250.5)})
		if err != nil || sh.TrackingNumber == "" || sh.COD != 125050 || sh.LabelFormat != "pdf" || len(sh.Raw) == 0 {
			t.Fatalf("%s create = %+v %v", c.ID(), sh, err)
		}
		if d, ok := NextPoll(sh.Status); !ok || d <= 0 {
			t.Fatalf("%s open shipment must be polled", c.ID())
		}
		if err := c.Cancel(ctx, creds, "test", sh.TrackingNumber); err != nil {
			t.Fatalf("%s cancel = %v", c.ID(), err)
		}
		got, _ := c.Get(ctx, creds, "test", sh.TrackingNumber)
		if _, ok := NextPoll(got.Status); ok || got.Status != Cancelled {
			t.Fatalf("%s cancelled must stop polling: %v", c.ID(), got.Status)
		}
	}
}

func TestStatusRules(t *testing.T) {
	if len(AllStatuses) != 12 {
		t.Fatalf("canonical statuses = %d, want 12", len(AllStatuses))
	}
	if RTO.Restocks() || !Returned.Restocks() {
		t.Fatal("restock only on returned, never on rto started")
	}
	m := StatusMap{"DELIVERED": Delivered, "45": Delivered}
	if m.Of(" delivered ") != Delivered || m.Of("45") != Delivered || m.Of("SOMETHING") != Unknown {
		t.Fatal("status map")
	}
}

func TestSealerBindsAndHides(t *testing.T) {
	s, err := NewSealer("0123456789abcdef0123456789abcdef")
	if err != nil {
		t.Fatal(err)
	}
	tid := uuid.New()
	enc, err := s.Seal(tid, "bosta", "prod", Credentials{"apiKey": "super-secret-value"})
	if err != nil || bytes.Contains(enc, []byte("super-secret-value")) {
		t.Fatalf("sealed blob leaks the secret: %v", err)
	}
	c, err := s.Open(tid, "bosta", "prod", enc)
	if err != nil || c["apiKey"] != "super-secret-value" {
		t.Fatalf("open = %v %v", c, err)
	}
	if _, err := s.Open(tid, "bosta", "test", enc); err == nil {
		t.Fatal("a blob must not open for another environment")
	}
	if _, err := s.Open(uuid.New(), "bosta", "prod", enc); err == nil {
		t.Fatal("a blob must not open for another store")
	}
	// What the dashboard sees and what a log line prints never carry a credential value.
	var logs bytes.Buffer
	slog.New(slog.NewTextHandler(&logs, nil)).Info("connected", "connection", Connection{Carrier: "bosta", Environment: "prod", Status: "ok"})
	out, _ := json.Marshal(Connection{Carrier: "bosta", Environment: "prod", Status: "ok"})
	if strings.Contains(logs.String()+string(out), "super-secret-value") {
		t.Fatal("credential value reached a log or an API answer")
	}
}

func TestMatchStatementAndCSV(t *testing.T) {
	csvText := string(rune(0xFEFF)) + "رقم الشحنة,المبلغ,الرسوم,المرجع\nT-1,975.00,25,R1\nT-2,400,0,R1\nT-9,10,0,R1\n"
	lines, err := ParseStatementCSV(strings.NewReader(csvText))
	if err != nil || len(lines) != 3 || lines[0].Amount != 97500 || lines[0].Fees != 2500 {
		t.Fatalf("csv = %+v %v", lines, err)
	}
	open := []Receivable{{TrackingNumber: "T-1", Expected: 100000}, {TrackingNumber: "T-2", Expected: 50000}, {TrackingNumber: "T-3", Expected: 1000}}
	matched, unknown := MatchStatement(open, lines)
	if len(matched) != 2 || len(unknown) != 1 || unknown[0].TrackingNumber != "T-9" {
		t.Fatalf("matched %+v unknown %+v", matched, unknown)
	}
	if matched[0].Status != "remitted" || matched[1].Status != "discrepancy" {
		t.Fatalf("statuses = %s %s", matched[0].Status, matched[1].Status)
	}
	if _, err := ParseStatementCSV(strings.NewReader("a,b\n1,2\n")); err == nil {
		t.Fatal("a file without the needed columns must be refused")
	}
	var _ money.Piasters = matched[0].Remitted
}

// A receivable stored with surrounding whitespace must be settled once: the second line carrying
// its number goes to the unknown list instead of matching the same receivable again.
func TestMatchStatementSettlesOnce(t *testing.T) {
	open := []Receivable{{TrackingNumber: " T-1 ", Expected: 100000}}
	lines := []StatementLine{{TrackingNumber: "T-1", Amount: 100000}, {TrackingNumber: "T-1", Amount: 90000}}
	matched, unknown := MatchStatement(open, lines)
	if len(matched) != 1 || matched[0].TrackingNumber != " T-1 " || matched[0].Status != "remitted" {
		t.Fatalf("matched = %+v", matched)
	}
	if len(unknown) != 1 || unknown[0].Amount != 90000 {
		t.Fatalf("the second line must be unknown: %+v", unknown)
	}
}

// An amount whose piasters do not fit int64 must be refused, not wrapped into corrupt money.
func TestParseStatementCSVRefusesAbsurdAmounts(t *testing.T) {
	if _, err := ParseStatementCSV(strings.NewReader("tracking,amount\nT-1,99999999999999999999999\n")); err == nil {
		t.Fatal("an absurd amount must be refused")
	}
	if _, err := ParseStatementCSV(strings.NewReader("tracking,amount,fees\nT-1,100,\n")); err != nil {
		t.Fatalf("a normal row must pass: %v", err)
	}
}

// pushStub is a stub company that parses pushes.
type pushStub struct{ *stub }

func (p *pushStub) ParseHook(raw []byte) (string, Event, *money.Piasters, error) {
	if !json.Valid(raw) || string(raw) == "{}" {
		return "", Event{}, nil, ErrRejected
	}
	return "T-1", Event{Status: Delivered}, nil, nil
}

// The dashboard's connect form reads the capabilities by these JSON names; without them it showed
// no credential fields at all (owner, 2026-11-30).
func TestCapabilitiesJSONNames(t *testing.T) {
	b, err := json.Marshal(newStub("x", true).Capabilities())
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"cancel":true`, `"cancelNote":"`, `"labels":true`, `"webhooks":true`, `"credentialField":[{"key":"apiKey","label":"مفتاح الربط","secret":true}]`} {
		if !strings.Contains(string(b), want) {
			t.Fatalf("missing %s in %s", want, b)
		}
	}
}

// A blank or negative statement amount must never close a COD receivable, and money arriving
// against a zero-expected receivable is a discrepancy for review, not a clean remittance.
func TestStatementRefusesBlankAndNegativeAmounts(t *testing.T) {
	for _, csvText := range []string{
		"tracking,amount\nT-1,\n",
		"tracking,amount\nT-1,-500\n",
		"tracking,amount,fees\nT-1,500,-10\n",
	} {
		if _, err := ParseStatementCSV(strings.NewReader(csvText)); err == nil {
			t.Fatalf("statement %q must be refused", csvText)
		}
	}
	matched, _ := MatchStatement([]Receivable{{TrackingNumber: "T-1", Expected: 0}},
		[]StatementLine{{TrackingNumber: "T-1", Amount: 50000}})
	if len(matched) != 1 || matched[0].Status != "discrepancy" {
		t.Fatalf("zero-expected match = %+v", matched)
	}
}

// A company's negative or absurd decimal must not wrap into piasters.
func TestPiastersRefusesCorruptValues(t *testing.T) {
	if Piasters(-5) != 0 || Piasters(1e30) != 0 || Piasters(12.5) != 1250 {
		t.Fatalf("Piasters = %d %d %d", Piasters(-5), Piasters(1e30), Piasters(12.5))
	}
}

type testEnvStub struct{ *stub }

func (testEnvStub) SupportsTestEnv() bool { return true }

// A company without a test host never takes test credentials (they would reach its live service),
// and creating a shipment never falls back to a test account.
func TestTestEnvironmentRules(t *testing.T) {
	plain := newStub("plain", false)
	withTest := testEnvStub{newStub("withtest", false)}
	if SupportsTestEnv(plain) || !SupportsTestEnv(withTest) {
		t.Fatal("SupportsTestEnv")
	}
	for _, tc := range []struct {
		c      Carrier
		create bool
		want   string
	}{
		{plain, false, "prod"}, {plain, true, "prod"},
		{withTest, false, "prod,test"}, {withTest, true, "prod"},
	} {
		if got := strings.Join(envsFor(tc.c, tc.create), ","); got != tc.want {
			t.Fatalf("envsFor(%s, create=%v) = %s, want %s", tc.c.ID(), tc.create, got, tc.want)
		}
	}
}

// A corrected line later in the same statement settles a shipment whose first line was a
// discrepancy; a decimal comma is refused instead of multiplying the amount by 100.
func TestStatementCorrectedLineAndDecimalComma(t *testing.T) {
	open := []Receivable{{TrackingNumber: "T-1", Expected: 100000}}
	lines := []StatementLine{
		{TrackingNumber: "T-1", Amount: 50000},
		{TrackingNumber: "T-1", Amount: 97500, Fees: 2500},
		{TrackingNumber: "T-1", Amount: 100000},
	}
	matched, unknown := MatchStatement(open, lines)
	if len(matched) != 1 || matched[0].Status != "remitted" || matched[0].Remitted != 97500 || len(unknown) != 1 {
		t.Fatalf("matched = %+v unknown = %+v", matched, unknown)
	}
	if _, err := ParseStatementCSV(strings.NewReader("tracking,amount\nT-1,\"12,50\"\n")); err == nil {
		t.Fatal("a decimal comma must be refused")
	}
	got, err := ParseStatementCSV(strings.NewReader("tracking,amount\nT-1,\"1,250.50\"\n"))
	if err != nil || len(got) != 1 || got[0].Amount != 125050 {
		t.Fatalf("thousands comma = %+v %v", got, err)
	}
	if _, err := ParseStatementCSV(strings.NewReader("tracking,amount\nT-1,20000000\n")); err == nil {
		t.Fatal("an amount above the statement cap must be refused")
	}
}
