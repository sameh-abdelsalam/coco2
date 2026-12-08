// Package themes is koko's theme layer (owner, 2026-11-28; storefront plan
// S3b and S3c): one fixed, documented set of identifiers for everything a theme can show, Liquid
// templates rendered on the server with the store's live data, and a checker that refuses unsafe
// or broken templates before they are saved. Every theme (the bought themes, a merchant's AI tool,
// the koko team) talks to the store only through these identifiers; data and money stay with the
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

// SectionOrder is the order the home sections render in.
var SectionOrder = []string{"top_template", "slider_template", "categories_template", "featured_template", "home_products_grid_template", "list_template",
	"after_hero_template", "after_best_sellers_template", "after_categories_template", "after_trending_template", "bottom_template"}

// AddOnSections are added to the store's built-in home without replacing it (owner 2026-12-08): a
// design with only these keeps the whole built-in home and shows them above and below it.
var AddOnSections = map[string]bool{"top_template": true, "after_hero_template": true, "after_best_sellers_template": true,
	"after_categories_template": true, "after_trending_template": true, "bottom_template": true}

// PageSections are the add-on sections of the other store pages (owner 2026-12-08): each page keeps
// its built-in look and shows these at fixed places; the page's data-koko-block hooks restyle it.
var PageSections = map[string][]string{
	"product":  {"product_top_template", "product_after_details_template", "product_bottom_template"},
	"category": {"category_top_template", "category_bottom_template"},
}

// knownSection says whether key is a section of any page.
func knownSection(key string) bool {
	for _, s := range SectionOrder {
		if s == key {
			return true
		}
	}
	for _, list := range PageSections {
		for _, s := range list {
			if s == key {
				return true
			}
		}
	}
	return false
}

// ReplacesHome says whether a design replaces the built-in home (it has a home section that is not an add-on).
func ReplacesHome(sections map[string]string) bool {
	for _, k := range SectionOrder {
		if sections[k] != "" && !AddOnSections[k] {
			return true
		}
	}
	return false
}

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
	Language: "Liquid (Shopify syntax), rendered on the koko server",
	Sections: []Section{
		{ID: "top_template", Doc: "إضافة فوق الصفحة الرئيسية الحالية دون استبدالها (إذا كانت الأقسام top_template و bottom_template وحدها، تبقى الصفحة الأصلية كاملة).", Uses: "أي معرّف"},
		{ID: "slider_template", Doc: "شرائح أعلى الصفحة. أي قسم من هنا حتى list_template يستبدل الصفحة الرئيسية الأصلية كلها بأقسام الثيم.", Uses: "slides, hero_slides"},
		{ID: "categories_template", Doc: "الفئات.", Uses: "categories"},
		{ID: "featured_template", Doc: "منتجات مميزة.", Uses: "products, section"},
		{ID: "home_products_grid_template", Doc: "شبكة المنتجات.", Uses: "products, section"},
		{ID: "list_template", Doc: "قائمة منتجات إضافية.", Uses: "products, section"},
		{ID: "after_hero_template", Doc: "إضافة داخل الصفحة الأصلية بعد البنر الرئيسي ([data-koko-block=\"hero\"]).", Uses: "أي معرّف"},
		{ID: "after_best_sellers_template", Doc: "إضافة داخل الصفحة الأصلية بعد الأكثر مبيعًا ([data-koko-block=\"best-sellers\"]).", Uses: "أي معرّف"},
		{ID: "after_categories_template", Doc: "إضافة داخل الصفحة الأصلية بعد منتجات الأقسام ([data-koko-block=\"category-products\"]).", Uses: "أي معرّف"},
		{ID: "after_trending_template", Doc: "إضافة داخل الصفحة الأصلية بعد الرائج ([data-koko-block=\"trending\"]).", Uses: "أي معرّف"},
		{ID: "product_top_template", Doc: "صفحة المنتج: فوق المنتج. المعرّف product هو منتج الصفحة.", Uses: "product وأي معرّف"},
		{ID: "product_after_details_template", Doc: "صفحة المنتج: بعد الصور وزر الشراء ([data-koko-block=\"product-main\"]).", Uses: "product وأي معرّف"},
		{ID: "product_bottom_template", Doc: "صفحة المنتج: في آخر الصفحة بعد المنتجات المشابهة.", Uses: "product وأي معرّف"},
		{ID: "category_top_template", Doc: "صفحة القسم: فوق منتجات القسم. المعرّف category هو قسم الصفحة.", Uses: "category وأي معرّف"},
		{ID: "category_bottom_template", Doc: "صفحة القسم: تحت منتجات القسم.", Uses: "category وأي معرّف"},
		{ID: "bottom_template", Doc: "إضافة تحت الصفحة الرئيسية الحالية دون استبدالها، مثل بطاقة الموقع أو آراء العملاء.", Uses: "أي معرّف"},
	},
	Globals: []Field{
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
		{Attribute: `data-koko-add-to-cart="{{ product.id }}"`, Doc: "زر إضافة للسلة (مع data-koko-variant اختياري)."},
		{Attribute: `data-koko-buy-now="{{ product.id }}"`, Doc: "زر اشتر الآن."},
		{Attribute: `data-koko-quick-view="{{ product.id }}"`, Doc: "فتح المنتج في نافذة."},
		{Attribute: `data-koko-carousel`, Doc: "تحويل العنصر إلى عارض شرائح."},
		{Attribute: `data-koko-tabs`, Doc: "تبويبات: داخله أزرار data-koko-tab=\"اسم\" وأجزاء data-koko-panel=\"اسم\"؛ الأول مفتوح، والزر المفتوح عليه data-active."},
		{Attribute: `data-koko-order-form="{{ product.id }}"`, Doc: "فورم الطلب كاملًا داخل الصفحة: الاختيارات والكمية ثم التوصيل والدفع من المنصة. ضعه في عنصر فارغ."},
		{Attribute: `data-koko-countdown="2026-12-31T23:59"`, Doc: "عداد تنازلي يكتب الوقت الباقي داخل العنصر، وعليه data-ended عند الانتهاء."},
	},
	Rules: []string{
		"القالب يعرض البيانات فقط ولا يغيرها: الأسعار والمخزون والسلة والدفع والطلبات من المنصة دائمًا.",
		"لا سكربتات في قوالب التجار أو أدوات الذكاء الاصطناعي: لا <script> ولا on...= ولا javascript:. التفاعل عبر data-koko-*.",
		"كل نص من بيانات المتجر يصل إلى القالب آمنًا (HTML مُهرَّب)، فلا يحتاج القالب إلى escape.",
		"حجم القالب 200 كيلوبايت على الأكثر، وكل قالب يُفحص قبل الحفظ ويعيد رسالة خطأ واضحة.",
		"المعرّفات تُضاف ولا تُحذف ولا يتغير اسمها أبدًا داخل الإصدار نفسه.",
	},
}
