package metachannels

import (
	"context"
	"errors"
	"net"
	"net/http"
)

// Send failures, as the WhatsApp worker reads them: a passing one (Meta busy or limiting, the network)
// is tried again later and never shown to the merchant; any other is final and its reason, in the
// merchant's words, goes on the order under «يحتاج إجراء».

// sendError is a failed send with the merchant's reason; Temporary says whether to try again.
type sendError struct {
	reason string
	retry  bool
	cause  error
}

func (e *sendError) Error() string   { return e.reason }
func (e *sendError) Temporary() bool { return e.retry }
func (e *sendError) Unwrap() error   { return e.cause }

// Meta's codes that pass by themselves: throttling, a busy service, the per-customer pace.
var passingCodes = map[int]bool{1: true, 2: true, 4: true, 17: true, 32: true, 613: true, 80007: true, 130429: true, 131000: true, 131016: true, 131056: true}

// Meta's final codes in the merchant's words.
var finalReasons = map[int]string{
	131026: "رقم العميل ليس عليه واتساب أو لا يستقبل الرسائل",
	131047: "انتهت مهلة 24 ساعة من آخر رسالة للعميل، والرسائل النصية لا تُرسل بعدها",
	131042: "لا توجد وسيلة دفع صالحة على حساب واتساب في Meta",
	131049: "لم تُرسل Meta رسالة التسويق هذه للعميل للحد من الرسائل التي تصله",
	131050: "أوقف العميل استقبال رسائل التسويق من المتجر",
	131031: "حساب واتساب للمتجر موقوف من Meta",
	132001: "الرسالة غير موجودة على حساب واتساب، أعد إرسال الرسائل للمراجعة",
	132015: "أوقفت Meta هذه الرسالة بسبب تقييم العملاء",
	132016: "عطّلت Meta هذه الرسالة بسبب تقييم العملاء",
	190:    "انتهى ربط رقم واتساب مع Meta، أعد ربطه",
}

// classify turns a Graph call's failure into a sendError.
func classify(err error) error {
	if err == nil {
		return nil
	}
	var se *sendError
	if errors.As(err, &se) {
		return err
	}
	var ge *graphError
	if errors.As(err, &ge) {
		if passingCodes[ge.Code] || ge.Status >= 500 || ge.Status == http.StatusTooManyRequests {
			return &sendError{reason: "Meta مشغولة الآن، وتُعاد المحاولة تلقائيًا", retry: true, cause: err}
		}
		if r, ok := finalReasons[ge.Code]; ok {
			return &sendError{reason: r, cause: err}
		}
		return &sendError{reason: "رفضت Meta الرسالة: " + ge.Message, cause: err}
	}
	var ne net.Error
	if errors.As(err, &ne) || errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return &sendError{reason: "تعذّر الوصول إلى Meta، وتُعاد المحاولة تلقائيًا", retry: true, cause: err}
	}
	return err
}
