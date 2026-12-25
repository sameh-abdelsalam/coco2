package orders

import (
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"coco/services/api/internal/customers"
)

// The weak signs of a script behind a store order (owner 2026-12-25). Each one also happens to a real
// buyer, so one alone never holds an order; weakNeeded together do. The numbers start mild and are
// tuned from what merchants release and mark fake.
const (
	weakNeeded     = 2
	fastestBuyer   = 5 * time.Second // from opening the cart to ordering, all the details typed
	phonesOneVisit = 5               // different phones ordering from one address and browser in an hour
	phonesOnePlace = 3               // other phones ordering to the same written address in a day
	placeLetters   = 12              // a shorter address («الدقي») is many people's
)

// weakSignals returns the reasons found, in the merchant's words: never the visitor's address or
// browser. The cart's speed counts only where it is the buyer's own (storefront_carts.timed).
func weakSignals(s *step, tx pgx.Tx, cart uuid.UUID) ([]string, error) {
	o := &s.order
	phone := customers.NormalizePhone(o.CustomerPhone)
	var fast bool
	var visitPhones, placePhones int
	var again bool
	err := tx.QueryRow(s.ctx, `WITH c AS (SELECT created_at, client_ip, user_agent, timed FROM storefront_carts WHERE tenant_id = $1 AND id = $2)
		SELECT COALESCE((SELECT timed AND NOW() - created_at < $3::interval FROM c), false),
			(SELECT COUNT(DISTINCT x.customer_phone) FROM storefront_carts x JOIN c ON x.client_ip = c.client_ip AND x.user_agent = c.user_agent
				WHERE x.tenant_id = $1 AND x.order_id IS NOT NULL AND x.client_ip <> '' AND x.updated_at > NOW() - INTERVAL '1 hour' AND x.customer_phone <> $4),
			(SELECT COUNT(DISTINCT o2.customer_phone_digits) FROM orders o2 WHERE o2.tenant_id = $1 AND o2.channel = 'store'
				AND md5(o2.customer_address) = md5($5) AND o2.created_at > NOW() - INTERVAL '1 day' AND o2.customer_phone_digits <> $4),
			EXISTS (SELECT 1 FROM orders o3 WHERE o3.tenant_id = $1 AND o3.customer_phone_digits = $4 AND o3.created_at > NOW() - INTERVAL '1 day'
				AND o3.id <> $6::uuid AND o3.delivery_status <> 'cancelled_before_ship')`,
		s.tid, cart, fastestBuyer, phone, o.CustomerAddress, o.ID).Scan(&fast, &visitPhones, &placePhones, &again)
	if err != nil {
		return nil, err
	}
	var found []string
	add := func(is bool, reason string) {
		if is {
			found = append(found, reason)
		}
	}
	add(fast, "أُرسل الطلب خلال ثوانٍ من فتح السلة")
	add(gibberish(o.CustomerName), "اسم العميل حروف عشوائية")
	add(gibberish(o.CustomerAddress), "العنوان حروف عشوائية")
	add(visitPhones+1 >= phonesOneVisit, "أرقام كثيرة طلبت من نفس الجهاز خلال ساعة")
	add(placePhones >= phonesOnePlace && utf8.RuneCountInString(o.CustomerAddress) >= placeLetters, "نفس العنوان مكتوب بأرقام مختلفة خلال يوم")
	add(again, "نفس الرقم طلب منتجات أخرى خلال 24 ساعة")
	return found, nil
}

// keyboardRows: five neighbouring keys in a row are a hand sliding on the keyboard, never a word.
var keyboardRows = []string{"ضصثقفغعهخحجد", "شسيبلاتنمكط", "ئءؤرلاىةوزظ", "qwertyuiop", "asdfghjkl", "zxcvbnm"}

// gibberish says a name or an address was not written by a person: no letters at all, one letter
// repeated, a slide on the keyboard, or Latin letters no word has. Runs are counted inside one word:
// «Bldg 5, Str 10» is a real address.
func gibberish(text string) bool {
	words := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) })
	if len(words) == 0 {
		return strings.TrimSpace(text) != ""
	}
	if slices.ContainsFunc(words, oddWord) {
		return true
	}
	letters := []rune(strings.Join(words, ""))
	return len(letters) >= 3 && !slices.ContainsFunc(letters, func(r rune) bool { return r != letters[0] })
}

func oddWord(word string) bool {
	letters := []rune(word)
	same, consonants := 0, 0
	for i, r := range letters {
		if i > 0 && letters[i-1] == r {
			same++
		} else {
			same = 1
		}
		if r >= 'a' && r <= 'z' && !strings.ContainsRune("aeiouy", r) {
			consonants++
		} else {
			consonants = 0
		}
		if same >= 5 || consonants >= 7 {
			return true
		}
		if i >= 4 {
			for _, row := range keyboardRows {
				if strings.Contains(row, string(letters[i-4:i+1])) {
					return true
				}
			}
		}
	}
	return false
}
