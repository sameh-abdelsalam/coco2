# PLAN: one status «يحتاج إجراء» (owner 2026-12-17)

Worktree `D:/koko-wt-wafail`, branch `fix/wa-failed-status`.

## Decisions (owner 2026-12-17)
- Every real problem that waits on the merchant is the shown status `action_needed` «يحتاج إجراء». Gone: statuses `confirmation_failed` «فشل التأكيد», `payment_failed` «فشل التحويل», the computed tab «تحتاج تدخّلك» (the status tab replaces it; sidebar counter and home card open it).
- Row red; its accordion opens by itself on top: «المشكلة» (one line) and «المطلوب» (one line), from the server, never typed in the page.
- A store without automatic confirmation keeps «جديد», with a small tip: «فعّل التأكيد التلقائي لتُرسل رسالة التأكيد للعميل على واتساب».
- Call rule in settings, two choices (big orders from the call amount; customers rated risky or critical), each: «واتساب ثم مكالمة» (today), «مكالمة فقط» (no message, «يحتاج إجراء» at once), «واتساب فقط» (the customer's confirm is enough).
- Customer writes a text while the order waits for the answer: «يحتاج إجراء», no new template (state `change_requested` reused; dead since 2026-12-08). Template button later.
- Meta refusals reach the order: wamid kept on the outbox; a failed webhook = the same reason as a refused send.

## Problems (one line each: problem | what to do)
- Transfer failed | انتهت مهلة التحويل ولم يصل المبلغ | ذكّر العميل، أو حوّل الطلب إلى الدفع عند الاستلام، أو ألغه.
- No reply | لم يرد العميل على رسالة التأكيد التلقائية على واتساب خلال N ساعة | اتصل بالعميل ثم أكّد الطلب أو ألغه.
- Call, big order | أكّد العميل على واتساب، لكن قيمة الطلب X، والطلبات من Y فأكثر تحتاج مكالمة | اتصل بالعميل ثم أكّد الطلب. Hint (small): «يمكن تغيير حد المكالمة من إعدادات التأكيد» linked to the settings.
- Call, risky customer | أكّد العميل على واتساب، لكن تقييمه «...» | اتصل بالعميل ثم أكّد الطلب. Hint: same settings link.
- Call only (no message) | الطلب يحتاج مكالمة قبل التأكيد حسب إعدادات التأكيد | اتصل بالعميل ثم أكّد الطلب أو ألغه.
- Customer wrote | أرسل العميل رسالة بخصوص الطلب: «النص» | اقرأ المحادثة ورد عليه، ثم أكّد الطلب أو عدّله أو ألغه.
- Customer confirmed, confirm failed | أكّد العميل، وتعذّر تأكيد الطلب: السبب (مخزون) | عدّل الطلب أو أكمل المخزون ثم أكّده.
- Customer cancelled, cancel failed | طلب العميل الإلغاء، وتعذّر الإلغاء: السبب | ألغِ الطلب يدويًا.
- Message not sent / refused by Meta | لم تصل رسالة التأكيد للعميل: سبب Meta | ما يقوله جدول Meta تحت.
- Refund due | مبلغ X مستحق للعميل | رد المبلغ من «رد المبلغ للعميل».
- Lost, compensation | الشحنة مفقودة ولم يصل تعويض شركة الشحن | عند وصول التعويض اضغط «تسجيل تعويض شركة الشحن» في صفحة الطلب (button link).

## Links in the action line
- Each action may carry one link: a page in the dashboard (القوالب, ربط القنوات, إعدادات التأكيد, the order's step) or Meta (WhatsApp Manager, Billing). «الدعم» is CoCo Orders support: a small WhatsApp icon (BrandIcons) at text size opening the support chat (201035036657, the intro site's number).
- Transfer reminder: template `payment_reminder` (coco_payment_reminder APPROVED on fareda 2026-12-11); step `remind_transfer` sends it when WhatsApp is ready.

## Meta reasons (one shared table: refused send and failed webhook)
- 131042 billing | لا توجد وسيلة دفع صالحة على حساب واتساب في Meta | أضف وسيلة دفع وحدد العملة من الفوترة في Meta Business Suite، ثم أعد الإرسال.
- 131026 undeliverable, 130403 blocked | رقم العميل لا يستقبل رسائل واتساب من المتجر | اتصل بالعميل هاتفيًا.
- 131021 | رقم العميل هو رقم المتجر نفسه | صحّح رقم العميل.
- 131047 | مرّت 24 ساعة على آخر رسالة من العميل | تُرسل رسائل الطلب كقوالب، أعد الإرسال.
- 131049, 131050, 131063 | Meta لم ترسل رسالة التسويق / العميل أوقف رسائل التسويق | لا شيء (رسائل السلة فقط).
- 368, 131031 | حساب واتساب للمتجر مقيّد من Meta | راجع حالة الحساب في WhatsApp Manager.
- 130497 | الحساب ممنوع من مراسلة هذه الدولة | لا إجراء من المنصة.
- 131048, 131064 | Meta حدّت الإرسال بسبب جودة الرقم | راجع جودة الرقم في WhatsApp Manager.
- 132001 | القالب غير موجود أو لم يُعتمد | أعد إرسال القوالب للمراجعة من «القوالب».
- 132015, 132016 | Meta أوقفت أو عطّلت القالب بسبب تقييم العملاء | تواصل مع الدعم.
- 131037 | اسم العرض للرقم لم يُعتمد | انتظر اعتماد الاسم في WhatsApp Manager.
- 131045, 133010, 33 | الرقم غير مسجّل أو محذوف في Meta | أعد ربط الرقم من «ربط القنوات».
- 190, 0, 10, 200 | انتهى ربط رقم واتساب | أعد ربط الرقم من «ربط القنوات».
- 132000, 132012, 132018, 131008, 131009, 100, 131051, 135000 | خطأ في بيانات الرسالة من المنصة | تواصل مع دعم كوكو أوردرز.
- Passing (retried, never shown): 1, 2, 4, 80007, 130429, 131000, 131016, 131056, 131057, 2494100, 5xx, 429.
- Any other code | رفضت Meta الرسالة: نص Meta | تواصل مع الدعم.

## Stages
1. Server: status from the reason (derive, viewOf, before of each step), problem + action per case, `manual` out, call rule settings, customer text, Meta table shared, wamid + failed webhook -> MarkSendFailed, migration 0122 (wamid, CHECK list, existing rows). Tests.
2. Dashboard: statuses, notes, tab removal and links, red row, accordion open with problem and action, call rule choices, tip for manual stores.
3. Docs (02, 03, 04, 11, 15, PROJECT_MAP), review, CI, live check.

## Progress log
- 2026-12-17: research done (code + Meta error codes page); wamid return value written (confirm.go, wasend.go), migration 0122 wamid written.
- 2026-12-17: stages 1-3 written in one change (`action_need.go`, `ActionNeedNote.tsx`, migration `0122_action_needed`, docs 02/03/04/11/14, PROJECT_MAP); code 0 the generic "support" (Meta's own text). Next: PR, CI, /code-review, /ponytail-review, live check after deploy.
- 2026-12-17: review fixes: paid-but-unconfirmable -> confirm_blocked; repeated Meta failure re-marks confirmation/payment orders only; problem computed once (`withAction` returns it); tier texts follow the risky rule; tests `action_need_pg_test.go` (failed webhook, customer text, call rules); docs/15.
