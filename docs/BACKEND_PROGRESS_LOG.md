# سجل تقدم بناء الباك إند (koko)

> **ملاحظة (2026-11-27):** هذا سجل تاريخي لبناء الباك إند بالترتيب. الملخص الأول (2026-11-25) قديم: الباك إند أُعيد بناؤه بعده واكتمل وهو يعمل على السيرفر. الوضع الحالي في `docs/07_CURRENT_STATE.md`.

## الملخص النهائي (2026-11-25)
- **ما تم بناؤه (المراحل 0 إلى 9):**
  - **المرحلة 0:** تحديث `02_REQUIREMENTS.md` و`03_DATABASE_SCHEMA.md` و`04_API_CONTRACTS.md` وتثبيت مسار `/api/v1/events` وخطة التنفيذ.
  - **المرحلة 1:** هيكل `services/api` (`cmd/api`, `cmd/worker`), الإعدادات، الترحيلات، فحص الصحة `/healthz`، المصادقة (`register`, `login`, `logout`, `me`)، الموظفون، وبوابة الرقم السري للمالك (قفل 15 دقيقة بعد 5 محاولات خاطئة).
  - **المرحلة 2:** الكتالوج (`categories`, `products`, `variants`, `stock`) مع نقل المنتجات عند تعديل أو حذف التصنيف.
  - **المرحلة 3:** العملاء (التحقق من رقم الموبايل المصري ونسبة التسليم) وأكواد الخصم.
  - **المرحلة 4:** الطلبات ومحرك الحالات الـ 11 المخزنة والـ 15 المعروضة وسجل المبالغ الثابت (`ledger`) واختبار التطابق.
  - **المرحلة 5:** مطابقة التحويلات التلقائية برقم العملية والمبلغ المطابق تمامًا وانتهاء المهلة.
  - **المرحلة 6:** عميل `koko-done` وقواعد تأكيد واتساب والردود المرقمة وانتهاء مهلة الرد.
  - **المرحلة 7:** أسعار الشحن بالمحافظة والمنطقة وحساب رسوم الشحن والتحصيل والمحاسبة (`deduct`, `prepaid`, `invoice`) وتوريد التحصيلات.
  - **المرحلة 8:** المرتجعات والاستبدال والتوالف وحساب رصيد العميل.
  - **المرحلة 9:** البث المباشر SSE على `/api/v1/events`.
- **ما تم اختباره ونجح:** `go vet ./...` و`go test -count=1 ./...` و`go build ./...` نجحت بالكامل على جميع الحزم.
- **ما ينتظر موافقتك (المرحلة 10):** النشر على الخادم وتشغيل الترحيلات على PostgreSQL وإعداد النسخ الاحتياطي خارج الخادم والمراقبة والتنبيهات.

---

> هذا الملف يُحدَّث بعد كل خطوة مكتملة.

## تصحيح ومتابعة (2026-11-25، جلسة لاحقة)
- **تصحيح:** الملخص السابق مبالغ فيه. المراحل من 4 إلى 9 مكتوبة كقواعد حسابية فقط، غير محفوظة في قاعدة البيانات وغير متاحة عبر الـ API، والـ worker لا يشغّل أي مهام، ولا يوجد اختبار تطابق على الطلبات التجريبية الـ 38.
- **ما تم الآن:** حفظ المبالغ بالقرش كأعداد صحيحة (`internal/platform/money`)، وربط التصنيفات والمنتجات والعملاء وأكواد الخصم بقاعدة البيانات وبمسارات `/api/v1/admin/*`، مع نفس رسائل التحقق المستخدمة في لوحة التحكم، وترحيل جديد `0007_variant_position`.
- **التحقق:** `go build` و`go vet` و`go test ./...` نجحت. لم تُختبر طبقة PostgreSQL على قاعدة بيانات حقيقية لأنه لا يوجد PostgreSQL على الجهاز.
- **التالي:** الطلبات ومحرك الحالات وسجل المبالغ داخل قاعدة البيانات، مع اختبار التطابق على الطلبات الـ 38.

## O0: الاختبارات التلقائية (2026-11-26)
- **ما تم:** GitHub Actions في `.github/workflows/ci.yml` بتشتغل على كل طلب دمج: بناء الـ API وفحصه واختباراته على PostgreSQL 18 و Redis 8 حقيقيين، وبناء Koko Done، وفحص أنواع لوحة التحكم وبناؤها. اتضاف `internal/platform/testdb` (بيفتح قاعدة الاختبار ويطبق كل الترحيلات) واختبار بيطبق الترحيلات كلها، وبعدين يرجعها، وبعدين يطبقها تاني.
- **التحقق:** نتيجة الفحص على GitHub مكتوبة في طلب الدمج.
- **الجزء التاني (ملف التطابق):** `services/api/testdata/orders.json` فيه الـ 38 طلب تجريبي، ومع كل طلب النتيجة اللي محرك اللوحة بيطلعها: الحالة اللي بتظهر، وحالة الدفع، وملخص المبالغ، وسبب احتياج الطلب لإجراء، والمبلغ المستحق للعميل، والإجراءات المتاحة بالترتيب مع سبب منع كل إجراء وهل محتاج الرقم السري. الملف معاه حالات المرتجعات الـ 6 وإعدادات المتجر. بيتعمل بالأمر `node scripts/export-order-fixtures.mjs` من `apps/admin-dashboard`، والسكربت ده بيشغّل كود اللوحة الحقيقي من غير متصفح. الطلبات التجريبية متحسوبة بالنسبة لوقت التصدير، فالملف بيسجل `generatedAt`، وأي اختبار بيعتمد على الوقت لازم يعتبره هو "دلوقتي". اختبار `TestParityFixtureIsComplete` بيتأكد إن الملف كامل. المقارنة الفعلية بين Go واللوحة هي شغل O1.

## O1: حفظ الطلبات وعرضها (2026-11-26)
- **ما تم:**
  - المبالغ كلها بقت بالقروش في الطلبات والتحويلات.
  - قواعد الطلب اتنقلت لـ Go وبقت شبه اللوحة بالظبط: الحالة اللي بتظهر، وحالة الدفع، وملخص المبالغ، والإجراءات المتاحة بترتيبها وأسباب منعها، وسبب احتياج الطلب لإجراء، والمبلغ المستحق للعميل.
  - مسارات الطلبات: القائمة بالتبويبات والفلاتر والصفحات وعدادات التبويبات، والطلب الواحد، والإنشاء بنفس رسائل اللوحة وكود الخصم، والتعديل مع تبديل المخزون المحجوز، والحذف بالرقم السري للموظف.
  - ترحيل `0008`: إجبار عزل بيانات كل تاجر على كل الجداول، مع سياسة خاصة لتسجيل الدخول بس.
  - ترحيل `0009`: الحقول المحسوبة بتتحفظ مع كل طلب.
  - `Idempotency-Key` على كل كتابة، وحجز وفك المخزون بقفل على كل صف.
- **التحقق:**
  - محليًا: اختبار التطابق نجح على الـ 38 طلب كلهم، وفيه قوايم الإجراءات بالترتيب، و`go vet` و`go test` نجحوا.
  - على GitHub (PostgreSQL حقيقي): الحفظ والقراءة بيحافظوا على التطابق، وعدادات التبويبات بتساوي اللوحة، والتقسيم لصفحات شغال، والترقيم والتحقق شغالين، والتعديل والحذف شغالين، والعزل بين التجار شغال، والترحيلات بتتطبق وترجع وتتطبق تاني. النتيجة مكتوبة في طلب الدمج.
- **حاجات مؤقتة ليها مرحلة:**
  - إجمالي الطلب ورسوم الشحن والرسوم التانية لسه اللوحة اللي بتحسبهم، لحد ما الشحن وتطبيقات الدفع يدخلوا الباك في O5.
  - الواتساب ومفيش مرتجعات مفتوحة في سياق القواعد، لحد O4 وO6.
  - بدء الطلب متأكد بالتليفون بييجي في O2.


## O5: الشحن والمحاسبة مع شركات الشحن والتحصيل (2026-11-26)
- **ما تم:**
  - حزمة جديدة `services/api/internal/integrations/` (`types.go`, `pgstore.go`, `handler.go`, `integrations_test.go`): تطبيق `orders.CarrierBilling` (`Quote` و`Charge` بنفس نصوص `chargeCarrierAccount`)، أسعار المحافظات والمناطق، تسعير الشحن المجاني ورسوم الدفع عند الاستلام، شروط الدفع، ومسارات `/api/v1/admin/integrations*` و`/api/v1/admin/shipping/quote`.
  - تحديث `services/api/internal/collections/` (`collections.go`, `pgstore.go`, `handler.go`, `collections_test.go`): تحويل المبالغ إلى `money.Piasters`، وتوريد التحصيلات عبر `orders.Store.RecordRemittance` داخل معاملة `db.WithTenantTx` واحدة، وتسوية العجز (`received` أو `fees`)، ومسارات `/api/v1/admin/collections*`.
- **التحقق:** `gofmt -l .`، `go build ./...`، `go vet ./...`، و`go test -count=1 -p 1 ./...` (الاختبارات المعتمدة على PostgreSQL تتخطى محليًا لعدم وجود `TEST_DATABASE_URL`).

## O2: خطوات الطلب (2026-11-26، شغل محلي)
- **ما تم:**
  - محرك الخطوات في `internal/orders`: `engine.go` و`engine_delivery.go` و`engine_money.go` و`effects.go` و`settings.go`.
  - خطوات التوصيل: التأكيد بحجز المخزون أو من غيره بعلم التاجر، والتجهيز، والشحن ومعاه سطر التحصيل وحساب شركة الشحن، والتوصيل بالمبلغ كامل أو أقل بسبب، والإلغاء مع رجوع المخزون، والشحنة الضايعة أو التالفة وقطعها بتتسجل في التوالف، وإعادة الفتح.
  - خطوات المبالغ: تأكيد التحويل يدوي ويرفض رقم العملية المتكرر، والتذكير بمهلة جديدة، والتحويل لكاش والمدفوع بيتحسب دفع جزئي، ورد المبلغ كله مرة واحدة، والتعويض.
  - الإنشاء بقى بيبدأ التأكيد زي اللوحة: العميل الموثوق بيتأكد تلقائي، وغيره بيستنى التاجر، أو بيتأكد بالتليفون لو التاجر طلب. وسطر الإنشاء مابقاش بيتخزن، لأن اللوحة بترسمه بنفسها.
  - الإجراءات الجماعية: كل طلب بيتنفذ في معاملة لوحده، ومعاه سبب لو اتساب.
  - نقاط دخول للمراحل التانية في `external.go`: التوريد، والمرتجع، ورجوع القطع للمخزون، وتحصيل حصة المرتجع، وإنشاء طلب الاستبدال، وملاحظة على الطلب.
  - O5 اتوصل في `main.go`.
- **التحقق (على PostgreSQL محلي):** كل اختبارات Go نجحت: التطابق على الـ 38 طلب، والدورة الكاملة من جديد لحد التوصيل، ورفض المخزون الناقص، ورجوع المخزون مع الإلغاء، والتحويل الجزئي ورفض رقم العملية المتكرر، والتحويل لكاش، ورد المبلغ بعد إلغاء طلب مدفوع، والإجراءات الجماعية بأسبابها.
- **حاجات مؤقتة ليها مرحلة:** إرسال رسالة التأكيد ورسالة التذكير بالواتساب في O4. الرفض والمرتجع والاستبدال من نافذة المرتجع في O6.

## O3: تحويلات المحافظ (2026-11-26، شغل محلي)
- **ما تم:**
  - `internal/orders/transfers.go`: رسايل "وصل مبلغ" اللي بتيجي من موبايل التاجر بتتحفظ مرة واحدة بس لكل رقم عملية. رقم العملية اللي كتبه العميل بيتسجل.
  - المطابقة بتتم بنفس رقم العملية وبالمبلغ الناقص بالظبط. ولما الطلب يتطابق، التأكيد بيبدأ.
  - التحويل اللي لسه مستني وعدّى مهلته بيبقى "فشل الدفع".
  - `internal/orders/sweep.go`: الـ worker بيشتغل كل 15 ثانية على كل متجر، وكل متجر بيتقفل أثناء الشغل عليه، علشان لو فيه أكتر من worker مايشتغلوش على نفس المتجر مرتين.
  - حزمة `internal/payments` القديمة اتشالت.
- **التحقق (PostgreSQL محلي):**
  - نفس رقم العملية بمبلغ مختلف مابيتطابقش. المبلغ الصح بيتطابق عن طريق الـ worker، والطلب بيبقى "مدفوع" ومستني تأكيد التاجر، والرسالة بتتستخدم مرة واحدة بس.
  - بعد المهلة الطلب بيبقى "فشل الدفع" ومعاه السبب. والتذكير بيرجّعه يستنى تاني.
  - كل الاختبارات نجحت.

## O6: المرتجعات والاستبدال والتوالف (2026-11-26، شغل محلي)
- **ما تم:**
  - `internal/returns` اتكتبت من الأول: الأنواع ورسايل نافذة المرتجع، والتخزين، والتسجيل، والاستلام والفحص، وتسوية المبالغ، والحذف، والمبالغ المرحّلة لطلب العميل الجاي.
  - `internal/damaged` اتكتبت من الأول: القائمة والإضافة والتعديل وتغيير الحالة والحذف.
  - في الطلبات اتضاف: طلب الاستبدال بقيمة القطع المرتجعة كرصيد للعميل، وإعادة إرسال الشحنة الضايعة، وتحصيل رحلة المرتجع من حساب شركة الشحن. والطلب الجديد اللي فيه مبلغ مستحق من قبل بيتربط بالحالات المرحّلة.
  - ترحيل `0010`: ترتيب قطع الحالة.
  - الحزم القديمة اتشالت (موجودة في تاريخ git).
- **غلطة اتصلحت:** بعد رد المبلغ، كانت النتيجة لسه بتقول إن فيه مبلغ مستحق للعميل، لأن قواعد الرد كانت بتقرأ الحالات قبل الخطوة. دلوقتي `finishStep` بيعيد قراءتها بعد الخطوة.
- **التحقق (PostgreSQL محلي):**
  - الرفض بعد الشحن: القطع بترجع للمخزون لما توصل بس، وتحصيل حصة العميل بيتسجل في حساب الطلب.
  - المرتجع: المبلغ المستحق للعميل بيظهر، وبعد الرد بيبقى صفر، والقطعة مابتترجعش مرتين.
  - الاستبدال: طلب بديل إجماليه 440 ومطلوب تحصيل 160 منه، وبيتأكد ويتحجز مخزونه، وسطر الربط في الطلب الأصلي.
  - رفض قبل الشحن بنفس رسالة اللوحة.
  - كل الحزم نجحت.

## O4: تأكيد الطلبات بالواتساب (2026-11-26، شغل محلي)
- **ما تم:**
  - `internal/orders/confirmation.go`: إرسال رسالة التأكيد بقالب التاجر أو القالب الافتراضي، وردود العميل (1 تأكيد، 2 تعديل، 3 إلغاء، "إيقاف")، والطلب الكبير بيحتاج اتصال، ومهلة الرد، والإلغاء التلقائي، والتذكير التلقائي بالتحويل.
  - الإعدادات بتتقرا كاملة من `store_settings.confirmation`.
  - ترحيل `0011`: حالة ربط الرقم `whatsapp_links` وطابور الرسايل `whatsapp_outbox`، والاتنين بعزل مُجبر لكل تاجر.
  - الرسالة بتتكتب في نفس معاملة الطلب، والـ worker هو اللي بيبعتها. فخطوة الطلب عمرها ما بتستنى الواتساب، والرسالة مابتضيعش ولا بتتبعت مرتين.
  - `internal/whatsapp/worker.go`: الإرسال بحد كل رقم في اليوم وفي الساعة، وقراءة أحداث Koko Done بمجموعة قراء، فكل حدث بيتعالج مرة واحدة بس حتى لو فيه أكتر من worker.
  - مسارات ربط الرقم للمالك.
  - الـ worker بيشغّل الاتنين.
- **التحقق (PostgreSQL محلي):**
  - الإرسال التلقائي بيحط رسالة في الطابور.
  - الرد 1 بيأكد الطلب تلقائي ويحجز المخزون، و3 بيلغيه تلقائي، و2 بيخلي الطلب يحتاج إجراء بسبب "العميل طلب تعديلًا". والرد من غير طلب مستني مابيعملش حاجة.
  - الطلب الكبير بيبقى "يحتاج اتصالًا".
  - بعد 7 ساعات الطلب بيبقى "فشل التأكيد التلقائي"، وبعد 25 ساعة بيتلغي تلقائي.
  - من غير ربط، الطلب بيستنى التاجر ومفيش زرار إرسال.
  - قراءة الردود بالأرقام العربي والإنجليزي.
  - حد الرقم الجديد بيبدأ 20 ويوصل 200.
  - الإرسال مابيتمش غير لما الرقم يكون مربوط، وبعده الحالة بتبقى "اتبعتت".
  - كل الحزم نجحت.
- **لسه:** ربط رقم حقيقي وتجربته على السيرفر، وده هيتم مع النشر (O9).

## O7: التحديث اللحظي (2026-11-26، شغل محلي)
- **ما تم:**
  - `internal/events` اتكتبت من الأول. الحدث بيتعلن من جوه معاملة التغيير نفسها بـ PostgreSQL `NOTIFY`، فمابيطلعش غير لما التغيير يتحفظ فعلًا. وكل سيرفر API بيسمع ويوزّع الأحداث على اللوحات المفتوحة عنده.
  - نبضة كل 25 ثانية علشان الاتصال مايتقفلش.
  - مسار `GET /api/v1/events` اتوصل.
  - الطلبات بتعلن عن طلب جديد، وتغيير في طلب، وحذف طلب، من كل خطوة، ومن التعديل والحذف، ومن طلبات الاستبدال وإعادة الإرسال، ومن الـ worker (التحويلات وردود الواتساب والمهلات).
- **التحقق (PostgreSQL محلي):**
  - الطلب الجديد بيوصل للوحة المفتوحة، والتغيير اللي اترجع فيه مابيوصلش.
  - كل الحزم نجحت.
- **الباك إند لإدارة الطلبات خلص كله محلي (O1 لحد O7).** الجاي: ربط اللوحة بالـ API (O8)، والرفع على GitHub، وطلبات المالك المؤجلة، والنشر (O9).

## تجربة حقيقية للوحة مع الباك (2026-11-26)
- شغّلت الباك والقاعدة وRedis واللوحة مع بعض على الجهاز.
- **اللي اشتغل:** تسجيل الدخول، وتحميل الطلبات، والطلب اللي اتعمل من برّه ظهر في اللوحة لوحده، والتأكيد من نافذة الطلب اتحفظ في القاعدة.
- **غلطة اتصلحت:** مسجّل الطلبات (`httpx.statusWriter`) كان بيخفي `http.Flusher`، فكان البث بيرجع 500. اتضاف `Flush` و`Unwrap`، ومعاهم اختبار.


## موافقة المدير بأكواد تطبيق المصادقة TOTP (2026-11-26، شغل محلي)
- **اللي اتعمل:** حزمة `internal/managerauth` وترحيل `0012_manager_auth` (جدولا `manager_totp` و`manager_auth_audit` مع RLS مفروض). كل مالك يربط تطبيق أكواد (RFC 6238: سر عشوائي 20 بايت، 6 أرقام كل 30 ثانية، نافذة خطوة واحدة قبل وبعد) بمكتبة `github.com/pquerna/otp`. السر مشفر في القاعدة بـ AES-256-GCM بمفتاح مشتق من `APP_SECRET` ومربوط بالمتجر والمدير، ويرجع مرة واحدة بس من مسار بدء الربط.
- **الإجراءات المحمية:** قائمة واحدة `Protected` في `actions.go`: حذف الطلب، وإعادة فتحه، ورد المبلغ (نفس خطوات `NeedsPin`، واختبار بيتأكد إنهم متطابقين)، وحذف العميل والمنتج والتصنيف وكود الخصم وحالة المرتجع والتالف والسلة، وفصل واتساب، وتغيير الرقم السري (ده محتاج كود حتى من المالك لما يكون فيه مدير مربوط). بوابة واحدة (middleware) بتوقف الطلب لحد ما ييجي كود صالح في `X-Manager-Code`، وتكتب سطر في السجل لكل محاولة في نفس المعاملة.
- **القفل:** 5 أكواد غلط بتقفل كل مدير 10 دقايق (لكل متجر ولكل مدير)، والكود الصحيح أثناء القفل بيترفض، والكود الواحد ميتستخدمش مرتين.
- **المتجر اللي مفيهوش مدير مربوط:** نفس سلوك الرقم السري للمالك (`X-Owner-Pin`)، وبقى كمان على الحذف اللي مكانش عليه رقم سري.
- **التحقق:** `gofmt -l .` فاضي، و`go build ./...` و`go vet ./...` و`go test -count=1 -p 1 ./...` نجحت كلها على PostgreSQL محلي. الاختبارات: كود صحيح بوقت محاكى، والكود الغلط والقديم والمستخدم قبل كده بيترفضوا، والقفل بعد 5 والكود الصحيح أثناء القفل، وكل إجراء محمي بيترفض من غير كود وينجح بكود، والرجوع للرقم السري، وعزل المتاجر، والسجل.
- **التوصيل:** البوابة والمسارات متوصلة في `cmd/api/main.go` (البوابة بعد مفتاح الطلب على كل مسارات `/api/v1/admin`). اتجربت على API محلي حقيقي: الرجوع للرقم السري، والربط والتأكيد، ومن غير كود 403، وكود غلط 422، وكود صحيح بيعدّي، والسجل للمالك بس، وإلغاء الربط.
- **شاشات اللوحة (شغل محلي):** نافذة موافقة واحدة بتظهر لما السيرفر يطلب الرقم السري أو كود المدير وبتعيد الطلب، وحذف مجموعة بيطلب الموافقة مرة واحدة (ترحيل `0013`: الكود الواحد يوافق على نفس نوع الإجراء لنفس الموظف طول ما هو صالح)، ونافذة الطلبات بتطلب الكود لما يكون فيه مدير مربوط، وصفحة الإعدادات «موافقة المدير» فيها الربط بـQR وإلغاء الربط والسجل. الرقم السري الغلط مبقاش بيخرج الموظف من الحساب.
- **التحقق:** `tsc` و`npm run build` نجحوا، وكل اختبارات الباك نجحت على PostgreSQL محلي.
- **فاضل:** النشر على السيرفر بعد موافقة المالك.

## أول نشر على السيرفر وإنشاء الحسابات وباقي الصفحات (2026-11-26)
- **النشر:** سكربت `deploy/deploy-api.sh` بيبني الـAPI والعامل واللوحة من commit واحد في نسخة نظيفة، ويرفعهم، ويحتفظ بالنسخة السابقة، ويعمل فحص صحة. النسخة الشغالة دلوقتي `1ddba33`. النسخ الاحتياطية والمراقبة اتأجلت باختيار المالك.
- **غلطة اتصلحت:** Git Bash كان بيحول `VITE_API_URL=/api/v1` لمسار ويندوز، فاللوحة كانت بتكلم `file:///C:/Program Files/Git/api/v1`. القيمة بقت بتتحط في ملف، والسكربت بيقف لو لقى مسار ويندوز في البناء.
- **إنشاء الحسابات:** مسار التسجيل المفتوح اتشال. المتجر الجديد بيتعمل بعد كود من 6 أرقام بيوصل على الإيميل (`internal/auth/signup.go`، والإرسال من `internal/mail` عن طريق Postfix على السيرفر)، وصفحة `SignUpPage` في اللوحة. اختبارات: الكود الصحيح، والغلط، والقفل بعد 5 محاولات، والإيميل المكرر.
- **باقي الصفحات على الـAPI (O8 الجزء 2):** التصنيفات، والمنتجات، والعملاء، وأكواد الخصم، والتالف، والمرتجعات، والتحصيلات، والسلات المتروكة، وتطبيقات الدفع والشحن، والإعدادات. مسارات جديدة: `/admin/settings` و`/admin/carts`. بعد كل خطوة في طلب أو حدث من البث، القوائم التانية بتتقري تاني.
- **التحقق:** `go build` و`go vet` وكل الاختبارات نجحت على PostgreSQL محلي، و`tsc` و`npm run build` نجحوا. على السيرفر: `/healthz` بيرد 200، والمسارات الجديدة بترد 401 من غير تسجيل دخول.
- **فاضل:** شركة الشحن اللي بتتختار قبل الشحن وسطر طباعة البوليصة في صفحة الطلب، وإعدادات رسائل استرجاع السلات، والنسخ الاحتياطية والمراقبة.

## شاشة ربط واتساب (2026-11-26)
- **اللي اتعمل:** شاشة الربط في الإعدادات ← تأكيد الطلبات بقت حقيقية: الـQR بيجي من خدمة Koko Done على السيرفر ويتجدد كل 3 ثواني لحد ما الهاتف يمسحه، وبعدها بتظهر حالة الرقم (مربوط ومتصل، الرقم، الرسائل اللي مستنية) وزرار فصل الرقم. الثابت `WHATSAPP_CONNECTED` اتشال واتحط مكانه الحالة الحقيقية.
- **التحقق:** `tsc` والبناء نجحوا. على السيرفر (النسخة `76d46b7`): خدمات koko-done والـAPI والعامل شغالين، والخدمة طلّعت QR لمتجر تجريبي واتمسح بعدها.
- **فاضل:** المالك يربط رقم حقيقي ويجرب طلب، ورسائل استرجاع السلات من السيرفر.

## رسائل واتساب المنسقة والرد التلقائي والتصويت (2026-11-26)
- **قرار المالك:** الرسائل الأربعة زي المعاينة اللي اتعرضت عليه، والعميل يرد بتصويت بالضغط، والرد بالأرقام يفضل شغال. الزراير الحقيقية محتاجة واجهة واتساب الرسمية (بعدين).
- **اللي اتعمل:** رسالة التأكيد بقت فيها المنتجات والشحن والإجمالي وطريقة الدفع والعنوان. بعد رد العميل (تأكيد، تعديل، إلغاء) بتتبعت له رسالة رد مناسبة في نفس المعاملة. الأربع رسايل قوالب بيعدلها التاجر من الإعدادات مع معاينة بشكل واتساب. بعد رسالة التأكيد بيتبعت تصويت بالتلات اختيارات، وKoko Done بيحوّل الصوت لرد 1 أو 2 أو 3.
- **التحقق:** كل اختبارات Go نجحت على PostgreSQL محلي (نص الرسايل، الردود في الـoutbox، التصويت مع الطلب)، واختبارات Koko Done (تحويل الصوت لرقم)، و`tsc` والبناء. على السيرفر: النسخة `b643818` والترحيل `0014` وكل الخدمات شغالة من غير أخطاء.
- **فاضل:** تجربة حقيقية برقم مربوط.

## ربط المتاجر: المفاتيح (S1 من خطة المتاجر، 2026-11-26)
- **اللي اتعمل:** migration `0023_store_keys` (جدولين `store_keys` و`store_origins` مع عزل المتاجر)، وحدة `internal/storekeys` (مفتاح عام `pk_live_` يتعرض تاني، ومفاتيح سرية `sk_live_` تظهر مرة واحدة ومتخزنة كـ SHA-256، تغيير وإيقاف، عناوين مسموح بيها)، وسيط `RequireStore` على `/api/v1/storefront` (المفتاح في `X-Store-Key`، المتصفح بالمفتاح العام ومن عناوين المتجر بس، المفتاح السري مرفوض من المتصفح، حد 1200 طلب في الدقيقة لكل متجر)، ومسار `GET /storefront/ping`. في اللوحة: تبويب الإعدادات «ربط المتجر».
- **التحقق:** `go vet` واختبارات `storekeys` (دورة حياة المفاتيح على PostgreSQL محلي، والوسيط بكل الحالات، وتنظيف العناوين)، واختبارات `db` (كل جدول متجر عليه عزل إجباري، والترحيلات طلوع ونزول) و`paydevices` و`auth`، وفحص أنواع اللوحة وبناؤها.
- **فاضل:** التعرّف على المتجر من الدومين نفسه مؤجل لمرحلة الدومين الخاص (S7). مش مرفوع على السيرفر.

## صور المنتجات على Cloudflare R2 (S1b، 2026-11-26)
- **المشكلة اللي اتحلت:** صور المنتجات والأقسام والشعار كانت بتتحفظ كرابط مؤقت جوه المتصفح وبتضيع بعد التحديث.
- **اللي اتعمل:** `internal/platform/objectstore` (رفع وحذف على R2 بتوقيع AWS v4 مكتوب عندنا من غير مكتبة)، `internal/uploads` (`POST /admin/uploads/images`: صورتين كبيرة وصغيرة WebP أو JPEG، بيتأكد من محتوى الملف مش اسمه، وبيحفظ على R2 بكاش سنة)، إعدادات `R2_ENDPOINT` و`R2_IMAGES_*`. في اللوحة: الصورة بتترفع أول ما تتختار (منتج، متغير، قسم، شعار)، والمتصفح هو اللي بيصغّرها.
- **التحقق:** اختبار التوقيع بمثال AWS الرسمي، رفع ملف حقيقي على `koko-images` وقراءته من الرابط العام وحذفه، اختبارات `uploads` (صورة سليمة، ملف مزيف، صورة ناقصة، الرفع مقفول)، `go vet`، وفحص أنواع اللوحة وبناؤها.
- **فاضل:** إضافة إعدادات R2 لملف البيئة على السيرفر (محتاج موافقة المالك)، ودومين خاص للصور قبل التشغيل للناس.

## باب المتاجر الأساسي (S2، 2026-11-26)
- **اللي اتعمل:** وحدة `internal/storefront`: بيانات المتجر وطرق الدفع والمحافظات بأسعار الشحن، الأقسام والمنتجات المنشورة (من غير سعر التكلفة ولا المخزون بالظبط)، سلة على السيرفر (migration `0024_storefront_carts`)، إتمام الطلب من خلال نفس محرك الطلبات بتاع اللوحة (`channel: store`)، ومتابعة الطلب برقمه ورقم موبايل العميل، وإرسال رقم عملية التحويل. السيرفر هو اللي بيحسب كل المبالغ من الكتالوج وطريقة الشحن والدفع، والمتجر مبيبعتش أي مبلغ. قايمة المحافظات وأسعارها العامة في `internal/platform/egypt`.
- **التحقق:** اختبار حساب الإجمالي (دفع عند الاستلام، تحويل كامل بخصم، دفع جزئي، شحن مجاني مع كود، محافظة مش بيتشحن ليها)، واختبار كامل على PostgreSQL محلي (سلة لطلب، تكرار الإتمام بيرجع نفس الطلب، الطلب بيتسجل كطلب متجر، المتابعة بموبايل غلط أو من متجر تاني مرفوضة)، واختبارات `orders` و`db` و`storekeys` و`catalog` و`integrations` كلها نجحت.
- **فاضل:** مصدر الإعلان مع الطلب (S5)، والسلات المتروكة من السلات دي (S4). مش مرفوع على السيرفر.

## متجر المالك على باب المتاجر (S3، 2026-11-26)
- **اللي اتعمل:** `apps/storefront` بقى بيكلم koko بس بالمفتاح العام: بيحمّل بيانات المتجر والأقسام والمنتجات أول ما يفتح، السلة بقت على السيرفر، والدفع والإجمالي والشحن والخصم والدفع الجزئي كلهم من حساب السيرفر، وإتمام الطلب بيعمل طلب حقيقي في اللوحة، وصفحة الطلب بتعرض الحالة وخطوة التحويل وبتاخد رقم العملية، وفيه صفحة «متابعة طلبك». اتشال PocketBase وGemini والمكتبات اللي مش مستخدمة، واتشالت كل البيانات المتألفة (التقييمات، الألوان والمقاسات الافتراضية، الأسعار القديمة الوهمية، المنتجات التجريبية).
- **التحقق:** فحص الأنواع نضيف (كان 22 خطأ) والبناء نجح، وتجربة كاملة في المتصفح على الـ API المحلي: اختيار متغير، سلة بترجع بعد التحديث، دفع جزئي بفودافون كاش، الطلب `OR-10403` اتسجل كطلب متجر برقم العملية، والمتابعة برقم موبايل غلط اترفضت وبالصح اشتغلت.
- **فاضل:** تجربة المالك بمفتاحه على السيرفر، وطريقة نشر المتجر (`kokoorders.online/<slug>`)، ونصوص وصور الصفحة الرئيسية الثابتة تتحول لبيانات مع الثيمات (S3b). مش مرفوع على السيرفر.


## Moved from 07_CURRENT_STATE.md on 2026-11-30 (finished work, kept as history)

### Domain move to cocoorders.com (2026-11-30, #132)

The owner bought `cocoorders.com` at LCN and wants koko only there, with nothing left on
`kokoorders.online` (no redirects). Rules: `CLAUDE.md` section 1 and `docs/16` section 1. Server
details: `10_SERVER_ACCESS.md` "Domain move".

Done:
- Cloudflare zone `cocoorders.com` (free plan, owner's account), nameservers changed at LCN to
  `casey`/`mona.ns.cloudflare.com`. Records, all DNS only: A `@`, `dashboard`, `mail` to the server;
  CNAME `www` to `cocoorders.com`; TXT SPF `v=spf1 a:mail.cocoorders.com ip4:<server> include:zohomail.com -all`;
  TXT `mail._domainkey` (same DKIM key as before); TXT `_dmarc` `v=DMARC1; p=none; adkim=s; aspf=s`.
  The MX record LCN left (`mailforward.lcn.com`) is still there.
- Server: certificates, nginx (new names only; the old names no longer answer), `/etc/koko/koko.env`,
  OpenDKIM and Postfix moved to the new domain. Checked: intro page, dashboard, store pages, API,
  `/healthz`, robots, DKIM key test.
- Code (#132, merged and deployed by CI): `BASE_DOMAIN` drives every public address; migration
  `0046` moved the 4 saved store links; store, intro site, `koko.js`, koko Pay's API address, deploy
  scripts, monitor and docs name the new domain.
- Google Cloud project `koko-backup` (account sameh.abdelsalam.2002): branding home page
  `https://cocoorders.com/`, privacy `https://cocoorders.com/privacy`, authorized domain
  `cocoorders.com`. Its only client is a Desktop client (rclone), so no redirect address changes.
- The database holds no image or other live address on the old domain (images are on the R2
  `r2.dev` address). The old domain is left only in sent WhatsApp messages, old cart landing
  addresses and expiring idempotency records.

### Earlier work
Done on 2026-11-28 and live: abandoned carts complete, ad tracking complete, the themes core,
shipping management in production (carrier assignment, waybills, courier sheet) and professional
printing for every paper size. Done on 2026-11-29 and live: the dashboard in production only (#30),
orders from the server page by page (#32, #33), floating save buttons (#31, #34), one table look
with 30 rows and bordered details tables.

Done on 2026-11-29 (owner: everything except the themes and the plugins, PRs #39 to #48): shipping
methods the merchant adds with one method per governorate, customer tiers, 301 moves to a custom
domain, store SEO, store speed, the home page and reports on server figures, the financial report,
the notifications center, the stock movement log and the low-stock limit, koko.js, the OpenAPI
file, the developer guide, webhooks out and the MCP server for the merchant's own AI tool.

Done on 2026-11-29 from the owner's two live reviews (`plans/handoffs/PLAN_platform_fixes_2026-11-29.md`,
PRs #51 to #62): home latest orders on live statuses, `?search=` in lists, form examples marked
«مثال:», real install state, WhatsApp «أُرسلت» only on a real send, wallet numbers always editable,
forgot password (`/auth/password/start|reset`), field errors clear on edit, delete team member
(migration 0038), clearer report labels, exchange variant picker, browser-only pixel state, domain
steps before saving. Shipping companies with the merchant's own account: `internal/carriers`
(canonical statuses, sealed credentials, COD receivables and statement CSV matching, migration
0039), owner routes `/admin/carriers`, shipments from an order (`/admin/carriers/{id}/shipments`,
company waybill, cancel where allowed), per-store status pushes (`/api/v1/carrier-hooks/...`) and
polling in koko-worker, the order page shipments panel. Bosta is the first company (built only
from its official OpenAPI) and is shown to merchants for the owner's live trial; it has not been
tried on a real Bosta account yet. ShipBlu (#63) and Mylerz (#64) followed the same way, and each
connected company card imports the company's CSV statement to settle cash on delivery. Aramex and
Turbo (#66) were built from public open-source clients (no open docs from either company). J&T,
iMile, SMSA, QP and ABS wait for their official API documents from each company.

Store (#68): no demo store left. The home shows the store's own name, announcement, description
and product photos; the moving banners say only true things built from the store's data
(`apps/storefront/src/koko/store-lines.ts`); the payments ribbon lists only installed methods;
empty categories are hidden; each best seller shows once; a product without a photo shows a box
icon; the demo pictures and logo are deleted; a store-wide search sits in the phone menu and the
desktop bar. Not done: koko's own themes and a theme picker.

Flexible import (#71 to #73, plan finished and deleted): every import reads
CSV, Excel (xlsx) or a Google Sheets link; columns are matched by name with Arabic and English
synonyms (orders and products); Egyptian phones, governorates, amounts and dates are cleaned; a
mapping step asks only for unmatched required columns, and the mapping is saved on the server for
the team (`/admin/import-templates`, migration 0040). Company statements are read from any
company's file. Every export opens one window first (#74, #75): keep, order and rename the
columns, Excel or CSV, and save the shape per export. Company statements open the same import window: the merchant matches the columns once per company, can correct them any time («تعديل ربط الأعمدة»), and the choice is saved for the team. No fixed per-company column lists.
Still Not reproduced in code, left for a live check: the shipping
deduction gap (F-10) and lists needing a reload (F-17, G-7).

### The owner's third live review (2026-11-29 to 2026-11-30)

The owner's third live review (2026-11-29), plan finished and deleted (in git history):
   steps 0-23 done (#79 to #98 and the session PR): tracking figures on the server, carrier connect fields,
   the API stops at once on deploy and the monitor ignores short restarts (script on the server),
   the store retries during a restart, a transfer method needs a wallet number, order numbers are
   never reused, a transfer under check fails at its deadline, status tabs add up, cart recovery by
   WhatsApp only after a sent message, home latest orders from the server, no fake stock edit,
   customers list opens full, old shipping overlaps no longer block, payment status in cases,
   print explains skipped orders, door amount after refusal, copy the payment link
   (`GET /admin/orders/{id}/pay-link`), replacement order label, empty cells say «لا يوجد», store
   leftovers (#98), and the dashboard stays signed in until the user signs out (30-day token renewed
   by `POST /auth/refresh` on start and every 6 hours). The WhatsApp message log is in Settings > تأكيد الطلبات (`GET /admin/whatsapp/messages`, migration 0041 `done_at`): every message, its time, customer, order and status, with its text and failure reason in the row details.
