package carriers

import (
	"encoding/csv"
	"errors"
	"io"
	"math"
	"regexp"
	"strconv"
	"strings"

	"coco/services/api/internal/platform/money"
)

// Receivable is a shipment's cash on delivery waiting to be matched with a company's statement.
type Receivable struct {
	TrackingNumber string
	Expected       money.Piasters
	OrderID        string // the order the shipment carries
}

// StatementLine is one row of a company's remittance statement (from its API or a CSV upload).
type StatementLine struct {
	TrackingNumber string
	Amount         money.Piasters
	Fees           money.Piasters
	Ref            string
}

// Match is the result for one receivable.
type Match struct {
	TrackingNumber string
	Expected       money.Piasters
	Remitted       money.Piasters
	Fees           money.Piasters
	Ref            string
	Status         string // remitted | discrepancy
}

// DiscrepancyBps is the gap (in basis points of the expected amount) above which a match is sent
// to the merchant for review instead of being settled; 2% per the spec.
const DiscrepancyBps = 200

// MatchStatement matches statement lines to receivables by tracking number, then by amount.
// A receivable is settled only by a statement line, never by a "delivered" event alone. Lines
// that match no receivable are returned apart so the merchant sees them.
func MatchStatement(open []Receivable, lines []StatementLine) (matched []Match, unknown []StatementLine) {
	byTracking := map[string]Receivable{}
	discrepancyAt := map[string]int{}
	for _, r := range open {
		byTracking[strings.TrimSpace(r.TrackingNumber)] = r
	}
	for _, l := range lines {
		// The map is keyed by the trimmed number, so the settled entry must be deleted by the
		// same key: a receivable stored with surrounding whitespace would otherwise be settled
		// again by every further line carrying its number.
		key := strings.TrimSpace(l.TrackingNumber)
		r, ok := byTracking[key]
		if !ok {
			unknown = append(unknown, l)
			continue
		}
		got := l.Amount + l.Fees // the company may pay the net of its fees
		status := "remitted"
		gap := int64(r.Expected - got)
		if gap < 0 {
			gap = -gap
		}
		if (r.Expected == 0 && got != 0) || (r.Expected > 0 && gap*10000 > int64(r.Expected)*DiscrepancyBps) {
			status = "discrepancy"
		}
		m := Match{TrackingNumber: r.TrackingNumber, Expected: r.Expected, Remitted: l.Amount, Fees: l.Fees, Ref: l.Ref, Status: status}
		if status == "remitted" {
			delete(byTracking, key) // settled once; a second line for it is unknown
		}
		// A discrepancy settles nothing, so a corrected line later in the same file still
		// matches; it replaces the discrepancy row instead of listing the shipment twice.
		if i, seen := discrepancyAt[key]; seen {
			matched[i] = m
			if status == "remitted" {
				delete(discrepancyAt, key)
			}
			continue
		}
		if status == "discrepancy" {
			discrepancyAt[key] = len(matched)
		}
		matched = append(matched, m)
	}
	return matched, unknown
}

// maxStatementPiasters is the largest amount or fee one statement line may carry (10 million EGP).
const maxStatementPiasters = 1_000_000_000

var thousandsRe = regexp.MustCompile(`^[0-9]{1,3}(,[0-9]{3})+(\.[0-9]+)?$`)

// ParseStatementCSV reads a company statement exported as CSV. The header names the columns:
// tracking (required), amount (required, pounds), fees (optional, pounds), ref (optional).
// Arabic or English headers are accepted.
func ParseStatementCSV(r io.Reader) ([]StatementLine, error) {
	rd := csv.NewReader(r)
	rd.FieldsPerRecord = -1
	head, err := rd.Read()
	if err != nil {
		return nil, errors.New("الملف فارغ أو ليس CSV")
	}
	col := map[string]int{}
	for i, h := range head {
		switch strings.ToLower(strings.TrimSpace(strings.TrimPrefix(h, string(rune(0xFEFF))))) {
		case "tracking", "tracking number", "awb", "رقم الشحنة", "رقم التتبع":
			col["tracking"] = i
		case "amount", "cod", "المبلغ", "المبلغ المحصل":
			col["amount"] = i
		case "fees", "fee", "الرسوم":
			col["fees"] = i
		case "ref", "reference", "المرجع", "رقم التوريد":
			col["ref"] = i
		}
	}
	if _, ok := col["tracking"]; !ok {
		return nil, errors.New("لا يوجد عمود رقم الشحنة في الملف")
	}
	if _, ok := col["amount"]; !ok {
		return nil, errors.New("لا يوجد عمود المبلغ في الملف")
	}
	cell := func(row []string, k string) string {
		i, ok := col[k]
		if !ok || i >= len(row) {
			return ""
		}
		return strings.TrimSpace(row[i])
	}
	pounds := func(s string, required bool) (money.Piasters, error) {
		if s == "" {
			if required {
				return 0, strconv.ErrSyntax
			}
			return 0, nil
		}
		// A comma is a thousands separator only in groups of three: "12,50" written with a
		// decimal comma must be refused, not read as 1250 pounds.
		if strings.Contains(s, ",") && !thousandsRe.MatchString(s) {
			return 0, strconv.ErrSyntax
		}
		f, err := strconv.ParseFloat(strings.ReplaceAll(s, ",", ""), 64)
		if err != nil {
			return 0, err
		}
		// A value whose piasters do not fit int64 would wrap through the float conversion and
		// corrupt every amount written from the statement, so it is refused like a bad number.
		p := math.Round(f * 100)
		// No shipment collects more than this; a bigger figure is a broken file, and keeping
		// amounts bounded keeps the matching arithmetic (amount + fees, gap x 10000) exact.
		if math.IsNaN(p) || p < 0 || p > maxStatementPiasters {
			return 0, strconv.ErrRange
		}
		return money.Piasters(p), nil
	}
	var out []StatementLine
	for line := 2; ; line++ {
		row, err := rd.Read()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, err
		}
		t := cell(row, "tracking")
		if t == "" {
			continue
		}
		amount, err := pounds(cell(row, "amount"), true)
		if err != nil {
			return nil, errors.New("مبلغ غير صحيح في السطر " + strconv.Itoa(line))
		}
		fees, err := pounds(cell(row, "fees"), false)
		if err != nil {
			return nil, errors.New("رسوم غير صحيحة في السطر " + strconv.Itoa(line))
		}
		if len(t) > 100 || len(cell(row, "ref")) > 100 {
			return nil, errors.New("رقم شحنة أو مرجع أطول من المسموح في السطر " + strconv.Itoa(line))
		}
		out = append(out, StatementLine{TrackingNumber: t, Amount: amount, Fees: fees, Ref: cell(row, "ref")})
	}
	return out, nil
}
