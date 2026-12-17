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

// sendError is a failed send with the merchant's reason; Temporary says whether to try again and
// Fix what the merchant does about it (orders.sendFixes).
type sendError struct {
	reason string
	fix    string
	retry  bool
	cause  error
}

func (e *sendError) Error() string   { return e.reason }
func (e *sendError) Temporary() bool { return e.retry }
func (e *sendError) Fix() string     { return e.fix }
func (e *sendError) Unwrap() error   { return e.cause }

// Meta's codes that pass by themselves: throttling, a busy service, the per-customer pace, upkeep.
var passingCodes = map[int]bool{1: true, 2: true, 4: true, 17: true, 32: true, 613: true, 80007: true, 130429: true, 131000: true, 131016: true, 131056: true, 131057: true, 2494100: true}

// metaFail is a final Meta code in the merchant's words, and the fix the order shows for it.
type metaFail struct{ reason, fix string }

// metaFails: Meta's final send codes (developers.facebook.com/docs/whatsapp/cloud-api/support/error-codes,
// read 2026-12-17), for a refused send and for a "failed" webhook alike.
var metaFails = map[int]metaFail{
	131042: {"لا توجد وسيلة دفع صالحة على حساب واتساب في Meta", "billing"},
	131026: {"رقم العميل لا يستقبل رسائل واتساب", "call"},
	130403: {"العميل حظر رقم المتجر على واتساب", "call"},
	131021: {"رقم العميل هو رقم المتجر نفسه", "phone"},
	131047: {"مرّت 24 ساعة على آخر رسالة من العميل، والرسائل النصية لا تُرسل بعدها", "call"},
	131049: {"لم تُرسل Meta رسالة التسويق هذه للحد من الرسائل التي تصل العميل", ""},
	131050: {"أوقف العميل استقبال رسائل التسويق من المتجر", ""},
	131063: {"رسائل التسويق موقوفة على حساب واتساب", ""},
	368:    {"حساب واتساب للمتجر مقيّد من Meta", "manager"},
	131031: {"حساب واتساب للمتجر مقيّد من Meta", "manager"},
	130497: {"حساب واتساب للمتجر ممنوع من مراسلة دولة العميل", "call"},
	131048: {"حدّت Meta الإرسال من الرقم بسبب جودته", "manager"},
	131064: {"حدّت Meta الإرسال من الرقم بسبب تصنيف القوالب", "manager"},
	132001: {"القالب غير موجود على حساب واتساب أو لم يُعتمد", "templates"},
	132015: {"أوقفت Meta القالب بسبب تقييم العملاء", "support"},
	132016: {"عطّلت Meta القالب بسبب تقييم العملاء", "support"},
	131037: {"اسم العرض لرقم واتساب لم يُعتمد بعد", "name"},
	131045: {"رقم واتساب غير مسجّل في Meta", "reconnect"},
	133010: {"رقم واتساب غير مسجّل في Meta", "reconnect"},
	33:     {"رقم واتساب محذوف من Meta", "reconnect"},
	190:    {"انتهى ربط رقم واتساب مع Meta", "reconnect"},
	10:     {"انتهى ربط رقم واتساب مع Meta", "reconnect"},
	200:    {"انتهى ربط رقم واتساب مع Meta", "reconnect"},
	132000: {"خطأ في بيانات الرسالة من المنصة", "support"},
	132012: {"خطأ في بيانات الرسالة من المنصة", "support"},
	132018: {"خطأ في بيانات الرسالة من المنصة", "support"},
	131008: {"خطأ في بيانات الرسالة من المنصة", "support"},
	131009: {"خطأ في بيانات الرسالة من المنصة", "support"},
	100:    {"خطأ في بيانات الرسالة من المنصة", "support"},
	131051: {"خطأ في بيانات الرسالة من المنصة", "support"},
	135000: {"خطأ في بيانات الرسالة من المنصة", "support"},
}

// metaFailOf is a final code's reason and fix; an unknown code keeps Meta's own words.
func metaFailOf(code int, message string) metaFail {
	if f, ok := metaFails[code]; ok {
		return f
	}
	if message == "" {
		return metaFail{"لم تصل الرسالة إلى العميل", "support"}
	}
	return metaFail{"رفضت Meta الرسالة: " + message, "support"}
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
		f := metaFailOf(ge.Code, ge.Message)
		return &sendError{reason: f.reason, fix: f.fix, cause: err}
	}
	var ne net.Error
	if errors.As(err, &ne) || errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		return &sendError{reason: "تعذّر الوصول إلى Meta، وتُعاد المحاولة تلقائيًا", retry: true, cause: err}
	}
	return err
}
