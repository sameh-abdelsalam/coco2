// Package themes is CoCo Orders' theme layer (owner, 2026-11-28; storefront plan
// S3b and S3c): one fixed, documented set of identifiers for everything a theme can show, Liquid
// templates rendered on the server with the store's live data, and a checker that refuses unsafe
// or broken templates before they are saved. Every theme (the bought themes, a merchant's AI tool,
// the CoCo Orders team) talks to the store only through these identifiers; data and money stay with the
// platform.
package themes

// Field is one identifier of an object: its name in templates, its type and what it holds.
type Field struct {
	Name string `json:"name"`
	Type string `json:"type"` // string | number | boolean | url | money | list<object> | object
	Doc  string `json:"doc"`
	// Aliases are other names the same value answers to (names the bought themes already use).
	Aliases []string `json:"aliases,omitempty"`
}

// Object is a top-level identifier or an item type (product, category, ...).
type Object struct {
	Name   string  `json:"name"`
	Doc    string  `json:"doc"`
	Fields []Field `json:"fields"`
}

// Section is a home page section a theme fills with a template.
type Section struct {
	ID   string `json:"id"`
	Doc  string `json:"doc"`
	Uses string `json:"uses"`
}

// Action is a platform block a template places with a data attribute; the store's own code runs
// it (templates never carry scripts).
type Action struct {
	Attribute string `json:"attribute"`
	Doc       string `json:"doc"`
}

// Spec is the whole theme contract, served at GET /api/v1/themes/spec for theme authors and AI tools.
type Spec struct {
	Version  string    `json:"version"`
	Language string    `json:"language"`
	Sections []Section `json:"sections"`
	Globals  []Field   `json:"globals"`
	Objects  []Object  `json:"objects"`
	Filters  []Field   `json:"filters"`
	Tags     []string  `json:"tags"`
	Actions  []Action  `json:"actions"`
	Rules    []string  `json:"rules"`
}

// SpecVersion changes only by adding identifiers; an identifier is never renamed or removed.
const SpecVersion = "1"

// knownSection says whether key is a template of a full theme.
func knownSection(key string) bool { return isFullPage(key) }

var productFields = []Field{
	{Name: "id", Type: "string", Doc: "معرّف المنتج الثابت."},
	{Name: "number", Type: "string", Doc: "رقم المنتج في الترقيم الموحد (PR-1001)."},
	{Name: "slug", Type: "string", Doc: "اسم المنتج في الرابط."},
	{Name: "url", Type: "url", Doc: "رابط صفحة المنتج في المتجر."},
	{Name: "name", Type: "string", Doc: "اسم المنتج.", Aliases: []string{"title"}},
	{Name: "description", Type: "string", Doc: "وصف المنتج.", Aliases: []string{"short_description", "meta_description"}},
	{Name: "category", Type: "string", Doc: "اسم فئة المنتج.", Aliases: []string{"type"}},
	{Name: "price", Type: "money", Doc: "السعر الحالي بالجنيه (أقل سعر بين المتغيرات)."},
	{Name: "compare_at_price", Type: "money", Doc: "السعر قبل الخصم، أو 0 إذا لا يوجد خصم."},
	{Name: "sale_price", Type: "money", Doc: "سعر البيع عند وجود خصم، وإلا يساوي السعر."},
	{Name: "on_sale", Type: "boolean", Doc: "عليه خصم."},
	{Name: "discount_percent", Type: "number", Doc: "نسبة الخصم المقربة."},
	{Name: "image", Type: "url", Doc: "الصورة الرئيسية.", Aliases: []string{"thumb", "thumbnail"}},
	{Name: "images", Type: "list<url>", Doc: "كل الصور بالترتيب.", Aliases: []string{"gallery"}},
	{Name: "available", Type: "boolean", Doc: "متاح للطلب.", Aliases: []string{"in_stock"}},
	{Name: "availability", Type: "string", Doc: "in_stock أو low_stock أو sold_out."},
	{Name: "quantity", Type: "number", Doc: "تقدير الكمية للعرض فقط: 0 نفد، 3 كمية قليلة، 99 متاح. الكمية الحقيقية لا تخرج من الخادم.", Aliases: []string{"stock", "total_quantity"}},
	{Name: "has_variants", Type: "boolean", Doc: "له متغيرات (مقاس، لون...)."},
	{Name: "variants", Type: "list<variant>", Doc: "المتغيرات."},
	{Name: "variations", Type: "list<variation>", Doc: "المتغيرات مجمعة كما تعرضها الثيمات (أزرار الألوان والمقاسات)."},
	{Name: "disable_orders_for_no_stock", Type: "boolean", Doc: "دائمًا true: المنتج النافد لا يُطلب."},
	{Name: "product_theme_data", Type: "object", Doc: "نصوص بطاقة المنتج: custom_badge_title وcard_description وsmall_description."},
}

var variantFields = []Field{
	{Name: "id", Type: "string", Doc: "معرّف المتغير (يُرسل مع الإضافة للسلة)."},
	{Name: "name", Type: "string", Doc: "اسم المتغير (أحمر / L)."},
	{Name: "price", Type: "money", Doc: "سعر المتغير."},
	{Name: "compare_at_price", Type: "money", Doc: "سعره قبل الخصم أو 0."},
	{Name: "image", Type: "url", Doc: "صورة المتغير."},
	{Name: "available", Type: "boolean", Doc: "متاح."},
	{Name: "availability", Type: "string", Doc: "in_stock أو low_stock أو sold_out."},
}

var variationFields = []Field{
	{Name: "type", Type: "string", Doc: "button أو color أو image."},
	{Name: "name", Type: "string", Doc: "اسم المجموعة."},
	{Name: "props", Type: "list<prop>", Doc: "الاختيارات: name, value, available, in_stock, out_of_stock, is_out_of_stock, disabled, is_disabled, quantity, stock, variant_id."},
}

var categoryFields = []Field{
	{Name: "id", Type: "string", Doc: "معرّف الفئة."},
	{Name: "slug", Type: "string", Doc: "اسم الفئة في الرابط."},
	{Name: "url", Type: "url", Doc: "رابط صفحة الفئة."},
	{Name: "name", Type: "string", Doc: "اسم الفئة.", Aliases: []string{"title"}},
	{Name: "description", Type: "string", Doc: "وصف الفئة."},
	{Name: "image", Type: "url", Doc: "صورة الفئة.", Aliases: []string{"thumb"}},
	{Name: "products_count", Type: "number", Doc: "عدد منتجاتها المنشورة.", Aliases: []string{"product_count", "total_products"}},
}

var slideFields = []Field{
	{Name: "image", Type: "url", Doc: "صورة الشريحة."},
	{Name: "mobile_image", Type: "url", Doc: "صورة الموبايل أو فارغ."},
	{Name: "alt", Type: "string", Doc: "وصف الصورة."},
	{Name: "url", Type: "url", Doc: "رابط عند الضغط أو فارغ."},
}

var storeFields = []Field{
	{Name: "name", Type: "string", Doc: "اسم المتجر."},
	{Name: "slug", Type: "string", Doc: "اسم المتجر في الرابط."},
	{Name: "url", Type: "url", Doc: "رابط المتجر."},
	{Name: "logo", Type: "url", Doc: "الشعار."},
	{Name: "bio", Type: "string", Doc: "نبذة."},
	{Name: "announcement", Type: "string", Doc: "شريط الإعلان (فارغ إذا كان متوقفًا)."},
	{Name: "phone", Type: "string", Doc: "هاتف المتجر."},
	{Name: "whatsapp", Type: "string", Doc: "واتساب المتجر."},
	{Name: "currency", Type: "string", Doc: "دائمًا ج.م."},
}

// Contract is the theme contract.
var Contract = Spec{
	Version:  SpecVersion,
	Language: "Liquid (Shopify syntax), rendered on the CoCo Orders server",
	Sections: []Section{
		{ID: "layout", Doc: "مطلوب. إطار كل صفحة: ضع {{ content_for_header }} و{{ content_for_page }} و{{ content_for_footer }} حيث تريد. وجوده يجعل التصميم ثيمًا كاملًا.", Uses: "page_name وأي معرّف"},
		{ID: "header", Doc: "رأس المتجر في كل صفحة (القائمة، الشعار، السلة).", Uses: "أي معرّف"},
		{ID: "footer", Doc: "ذيل المتجر في كل صفحة.", Uses: "أي معرّف"},
		{ID: "home", Doc: "مطلوب. الصفحة الرئيسية.", Uses: "products, categories, slides"},
		{ID: "product", Doc: "مطلوب. صفحة المنتج، وفيها زر الإضافة للسلة data-coco-add-to-cart أو فورم الطلب data-coco-order-form.", Uses: "product"},
		{ID: "category", Doc: "مطلوب. صفحة القسم.", Uses: "category, products"},
		{ID: "products", Doc: "كل المنتجات (/products).", Uses: "products, categories"},
		{ID: "search", Doc: "نتائج البحث (/search?q=).", Uses: "results, search_query"},
		{ID: "cart", Doc: "مطلوب. السلة: ضع <div data-coco-cart></div> حيث تظهر سلة المنصة.", Uses: "أي معرّف"},
		{ID: "checkout", Doc: "مطلوب. إتمام الطلب: ضع <div data-coco-checkout></div>.", Uses: "أي معرّف"},
		{ID: "track", Doc: "مطلوب. تتبع الطلب: ضع <div data-coco-track></div>.", Uses: "أي معرّف"},
		{ID: "not_found", Doc: "صفحة غير موجودة.", Uses: "أي معرّف"},
	},
	Globals: []Field{
		{Name: "content_for_page", Type: "string", Doc: "في layout فقط: محتوى الصفحة."},
		{Name: "content_for_header", Type: "string", Doc: "في layout فقط: قالب header بعد عرضه."},
		{Name: "content_for_footer", Type: "string", Doc: "في layout فقط: قالب footer بعد عرضه."},
		{Name: "page_name", Type: "string", Doc: "اسم الصفحة المعروضة (home, product, ...، أو page لصفحات التاجر)."},
		{Name: "results", Type: "list<product>", Doc: "في صفحة search: المنتجات المطابقة."},
		{Name: "search_query", Type: "string", Doc: "في صفحة search: كلمات البحث."},
		{Name: "store", Type: "object", Doc: "بيانات المتجر.", Aliases: []string{"shop"}},
		{Name: "products", Type: "list<product>", Doc: "منتجات القسم (المنشورة فقط)."},
		{Name: "categories", Type: "list<category>", Doc: "الفئات المنشورة."},
		{Name: "slides", Type: "list<slide>", Doc: "شرائح الصفحة الرئيسية.", Aliases: []string{"hero_slides"}},
		{Name: "section", Type: "object", Doc: "إعدادات القسم الحالي: id, title, subtitle, limit, category, view_all_url."},
		{Name: "theme_data", Type: "object", Doc: "إعدادات الثيم التي يغيرها التاجر (ألوان ونصوص). مفاتيحها حرة."},
		{Name: "theme", Type: "object", Doc: "theme.settings: نفس theme_data."},
		{Name: "currency", Type: "string", Doc: "ج.م"},
		{Name: "links", Type: "object", Doc: "روابط المنصة: home, products, cart, checkout, track_order."},
		{Name: "shipping", Type: "object", Doc: "الشحن: governorates (name, price) والمبلغ للشحن المجاني free_from ورسوم الدفع عند الاستلام cod_fee (فارغان إن لم يُحددا). استخدم | money للمبالغ."},
		{Name: "payments", Type: "list", Doc: "طرق الدفع: name و pay_on_delivery (الدفع عند الاستلام)."},
		{Name: "page", Type: "object", Doc: "صفحات الهبوط فقط: slug, title, description."},
		{Name: "product", Type: "product", Doc: "صفحات الهبوط فقط: منتج الصفحة عندما يحدد التاجر منتجًا (productId)."},
	},
	Objects: []Object{
		{Name: "product", Doc: "منتج منشور.", Fields: productFields},
		{Name: "variant", Doc: "متغير منتج.", Fields: variantFields},
		{Name: "variation", Doc: "مجموعة اختيارات (لون، مقاس).", Fields: variationFields},
		{Name: "category", Doc: "فئة منشورة.", Fields: categoryFields},
		{Name: "slide", Doc: "شريحة.", Fields: slideFields},
		{Name: "store", Doc: "المتجر.", Fields: storeFields},
	},
	Filters: []Field{
		{Name: "money", Type: "string", Doc: "1450 يصبح 1,450 ج.م"},
		{Name: "imgs", Type: "url", Doc: "رابط الصورة كما هو (للتوافق)."},
		{Name: "default, strip, append, prepend, downcase, upcase, first, last, where, map, times, minus, plus, divided_by, floor, ceil, round, modulo, split, join, size, truncate, strip_html, escape, slice, replace, remove, date", Type: "standard", Doc: "مرشحات Liquid القياسية."},
	},
	Tags: []string{"if", "elsif", "else", "unless", "case", "when", "for", "break", "continue", "assign", "capture", "comment", "raw", "liquid", "cycle", "increment", "decrement"},
	Actions: []Action{
		{Attribute: `data-coco-add-to-cart="{{ product.id }}"`, Doc: "زر إضافة للسلة (مع data-coco-variant اختياري)."},
		{Attribute: `data-coco-buy-now="{{ product.id }}"`, Doc: "زر اشتر الآن."},
		{Attribute: `data-coco-quick-view="{{ product.id }}"`, Doc: "فتح المنتج في نافذة."},
		{Attribute: `data-coco-carousel`, Doc: "تحويل العنصر إلى عارض شرائح."},
		{Attribute: `data-coco-tabs`, Doc: "تبويبات: داخله أزرار data-coco-tab=\"اسم\" وأجزاء data-coco-panel=\"اسم\"؛ الأول مفتوح، والزر المفتوح عليه data-active."},
		{Attribute: `data-coco-order-form="{{ product.id }}"`, Doc: "فورم الطلب كاملًا داخل الصفحة: الاختيارات والكمية ثم التوصيل والدفع من المنصة. ضعه في عنصر فارغ."},
		{Attribute: `data-coco-countdown="2026-12-31T23:59"`, Doc: "عداد تنازلي يكتب الوقت الباقي داخل العنصر، وعليه data-ended عند الانتهاء."},
	},
	Rules: []string{
		"القالب يعرض البيانات فقط ولا يغيرها: الأسعار والمخزون والسلة والدفع والطلبات من المنصة دائمًا.",
		"لا سكربتات في قوالب التجار أو أدوات الذكاء الاصطناعي: لا <script> ولا on...= ولا javascript:. التفاعل عبر data-coco-*.",
		"كل نص من بيانات المتجر يصل إلى القالب آمنًا (HTML مُهرَّب)، فلا يحتاج القالب إلى escape.",
		"حجم القالب 200 كيلوبايت على الأكثر، وكل قالب يُفحص قبل الحفظ ويعيد رسالة خطأ واضحة.",
		"حدود العرض: كل حلقة for تدور 500 مرة على الأكثر، وكل حلقات القالب معًا مليون مرة؛ كل نص تبنيه capture أو append أو prepend أو replace أو join حتى 64 كيلوبايت، والصفحة كلها حتى 4 ميجابايت. الوسم include غير متاح.",
		"المعرّفات تُضاف ولا تُحذف ولا يتغير اسمها أبدًا داخل الإصدار نفسه.",
	},
}
