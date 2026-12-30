package themes

// Starter is a complete, working full theme the AI tools start from (get_starter_theme, owner
// 2026-12-10): every page, every platform block, right-to-left, mobile first, prices read the right
// way (sale_price is what is paid). It is a skeleton to restyle and rewrite for each store, never
// shown to customers by itself; starter_test.go proves it passes every check and renders.
var Starter = Design{
	Slug: "starter",
	Sections: map[string]string{
		"layout": `<div class="site" dir="rtl" lang="ar">
{{ content_for_header }}
<main class="page page--{{ page_name }}">{{ content_for_page }}</main>
{{ content_for_footer }}
</div>`,

		"header": `{% if store.announcement != "" %}<div class="announce">{{ store.announcement }}</div>{% endif %}
<header class="header">
  <div class="container header__row">
    <a class="brand" href="{{ links.home }}">{% if store.logo != "" %}<img class="brand__logo" src="{{ store.logo }}" alt="{{ store.name }}">{% else %}<span class="brand__name">{{ store.name }}</span>{% endif %}</a>
    <div class="header__search" data-coco-search data-placeholder="ابحث عن منتج"></div>
    <nav class="header__actions" aria-label="روابط سريعة">
      <a class="icon-btn" href="{{ links.track_order }}" aria-label="تتبع الطلب"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7h11v10H3zM14 10h4l3 3v4h-7"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg></a>
      <a class="icon-btn" href="{{ links.cart }}" aria-label="السلة"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 4h2l2.4 11h11L21 8H6"/><circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/></svg><span class="cart-count" data-coco-cart-count></span></a>
    </nav>
  </div>
  <nav class="container cats" aria-label="الأقسام">
    <a href="{{ links.products }}">كل المنتجات</a>
    {% for c in categories limit: 8 %}<a href="{{ c.url }}">{{ c.name }}</a>{% endfor %}
  </nav>
</header>`,

		"footer": `<footer class="footer">
  <div class="container footer__grid">
    <div>
      <p class="footer__name">{{ store.name }}</p>
      {% if store.bio != "" %}<p class="muted">{{ store.bio }}</p>{% endif %}
      <p class="muted">اشترك ليصلك كل جديد والعروض أولًا.</p>
      <div class="newsletter" data-coco-newsletter data-placeholder="بريدك الإلكتروني" data-button="اشترك"></div>
    </div>
    <ul class="footer__links">
      <li><a href="{{ links.products }}">كل المنتجات</a></li>
      <li><a href="{{ links.track_order }}">تتبع طلبك</a></li>
      {% if store.whatsapp_url != "" %}<li><a href="{{ store.whatsapp_url }}" target="_blank">تواصل عبر واتساب</a></li>{% endif %}
      {% if store.social.instagram %}<li><a href="{{ store.social.instagram }}" target="_blank">انستجرام</a></li>{% endif %}
      {% if store.social.facebook %}<li><a href="{{ store.social.facebook }}" target="_blank">فيسبوك</a></li>{% endif %}
      {% if store.social.tiktok %}<li><a href="{{ store.social.tiktok }}" target="_blank">تيك توك</a></li>{% endif %}
    </ul>
    <ul class="footer__links">
      {% for p in payments %}<li>{{ p.name }}</li>{% endfor %}
      {% if shipping.free_from %}<li>شحن مجاني من {{ shipping.free_from | money }}</li>{% endif %}
    </ul>
  </div>
</footer>`,

		"home": `{% if slides.size > 0 %}
<h1 class="sr-only">{{ store.name }}</h1>
<section class="hero" data-coco-carousel>
  {% for s in slides %}<a class="hero__slide" href="{% if s.url != "" %}{{ s.url }}{% else %}{{ links.products }}{% endif %}"><img src="{{ s.image }}" alt="{{ s.alt }}"></a>{% endfor %}
</section>
{% else %}
<section class="intro container">
  <h1>{{ store.name }}</h1>
  {% if store.bio != "" %}<p class="muted">{{ store.bio }}</p>{% endif %}
  <a class="btn" href="{{ links.products }}">تسوّق الآن</a>
</section>
{% endif %}
{% if offers.size > 0 %}
<section class="container offers">
  {% for offer in offers %}<p class="offer"><strong>{{ offer.label }}</strong> بالكود <span class="offer__code">{{ offer.code }}</span>{% if offer.min_subtotal > 0 %} للطلبات من {{ offer.min_subtotal | money }}{% endif %}</p>{% endfor %}
</section>
{% endif %}
{% if categories.size > 0 %}
<section class="container block">
  <h2 class="block__title">الأقسام</h2>
  <div class="cat-grid">
    {% for c in categories limit: 8 %}<a class="cat-card" href="{{ c.url }}">{% if c.image != "" %}<img src="{{ c.image }}" alt="{{ c.name }}" loading="lazy">{% endif %}<span>{{ c.name }}</span></a>{% endfor %}
  </div>
</section>
{% endif %}
<section class="container block">
  <div class="block__head"><h2 class="block__title">أحدث المنتجات</h2><a href="{{ links.products }}">عرض الكل</a></div>
  <div class="grid">
    {% for product in products limit: 8 %}
    <article class="card">
      <a class="card__media" href="{{ product.url }}">{% if product.image != "" %}<img src="{{ product.image }}" alt="{{ product.name }}" loading="lazy">{% endif %}{% if product.on_sale %}<span class="badge">-{{ product.discount_percent }}%</span>{% endif %}</a>
      <a class="card__name" href="{{ product.url }}">{{ product.name }}</a>
      <p class="price">{{ product.sale_price | money }}{% if product.on_sale %} <s>{{ product.price | money }}</s>{% endif %}</p>
      {% if product.available %}<button class="btn btn--block" type="button" data-coco-add-to-cart="{{ product.id }}"{% unless product.has_variants %} data-coco-variant="{{ product.variants.first.id }}"{% endunless %}>أضف للسلة</button>{% else %}<span class="soldout">نفدت الكمية</span>{% endif %}
    </article>
    {% endfor %}
  </div>
</section>`,

		"product": `<section class="container product">
  <div class="product__gallery" data-coco-carousel>
    {% for img in product.images %}<img src="{{ img }}" alt="{{ product.name }}">{% endfor %}
  </div>
  <div class="product__info">
    <p class="muted">{{ product.category }}</p>
    <h1>{{ product.name }}</h1>
    <p class="price price--lg">{{ product.sale_price | money }}{% if product.on_sale %} <s>{{ product.price | money }}</s> <span class="badge badge--inline">-{{ product.discount_percent }}%</span>{% endif %}</p>
    {% if product.availability == "low_stock" %}<p class="warn">كمية قليلة متبقية</p>{% endif %}
    <div data-coco-order-form="{{ product.id }}"></div>
    <details class="more" open><summary>الوصف</summary><div class="policy">{{ product.description }}</div></details>
    <details class="more"><summary>الشحن والدفع</summary><div><ul>{% for p in payments %}<li>{{ p.name }}</li>{% endfor %}</ul>{% if shipping.free_from %}<p>شحن مجاني للطلبات من {{ shipping.free_from | money }}</p>{% endif %}{% if store.shipping_policy != "" %}<p class="policy">{{ store.shipping_policy }}</p>{% endif %}</div></details>
    {% if store.return_policy != "" %}<details class="more"><summary>الاسترجاع</summary><p class="policy">{{ store.return_policy }}</p></details>{% endif %}
  </div>
</section>
{% if related.size > 0 %}
<section class="container block">
  <h2 class="block__title">قد يعجبك أيضًا</h2>
  <div class="grid">
    {% for item in related limit: 4 %}
    <article class="card">
      <a class="card__media" href="{{ item.url }}">{% if item.image != "" %}<img src="{{ item.image }}" alt="{{ item.name }}" loading="lazy">{% endif %}</a>
      <a class="card__name" href="{{ item.url }}">{{ item.name }}</a>
      <p class="price">{{ item.sale_price | money }}{% if item.on_sale %} <s>{{ item.price | money }}</s>{% endif %}</p>
    </article>
    {% endfor %}
  </div>
</section>
{% endif %}`,

		"category": `<section class="container block">
  <h1 class="block__title">{{ category.name }}</h1>
  {% if category.description != "" %}<p class="muted">{{ category.description }}</p>{% endif %}
  {% if products.size == 0 %}<p class="empty">لا توجد منتجات في هذا القسم الآن. <a href="{{ links.products }}">تصفح كل المنتجات</a></p>{% endif %}
  {% if pagination.total > 1 %}<nav class="chips" aria-label="ترتيب المنتجات">{% for o in pagination.sort_options %}<a href="{{ o.url }}"{% if o.active %} data-active{% endif %}>{{ o.label }}</a>{% endfor %}</nav>{% endif %}
  <div class="grid">
    {% for product in products %}
    <article class="card">
      <a class="card__media" href="{{ product.url }}">{% if product.image != "" %}<img src="{{ product.image }}" alt="{{ product.name }}" loading="lazy">{% endif %}{% if product.on_sale %}<span class="badge">-{{ product.discount_percent }}%</span>{% endif %}</a>
      <a class="card__name" href="{{ product.url }}">{{ product.name }}</a>
      <p class="price">{{ product.sale_price | money }}{% if product.on_sale %} <s>{{ product.price | money }}</s>{% endif %}</p>
      {% if product.available %}<button class="btn btn--block" type="button" data-coco-add-to-cart="{{ product.id }}"{% unless product.has_variants %} data-coco-variant="{{ product.variants.first.id }}"{% endunless %}>أضف للسلة</button>{% else %}<span class="soldout">نفدت الكمية</span>{% endif %}
    </article>
    {% endfor %}
  </div>
  {% if pagination.pages > 1 %}<nav class="pager" aria-label="صفحات المنتجات">{% if pagination.prev_url != "" %}<a href="{{ pagination.prev_url }}">السابق</a>{% endif %}<span>{{ pagination.page }} من {{ pagination.pages }}</span>{% if pagination.next_url != "" %}<a href="{{ pagination.next_url }}">التالي</a>{% endif %}</nav>{% endif %}
</section>`,

		"products": `<section class="container block">
  <h1 class="block__title">كل المنتجات</h1>
  <nav class="chips" aria-label="الأقسام">{% for c in categories %}<a href="{{ c.url }}">{{ c.name }}</a>{% endfor %}</nav>
  {% if pagination.total > 1 %}<nav class="chips" aria-label="ترتيب المنتجات">{% for o in pagination.sort_options %}<a href="{{ o.url }}"{% if o.active %} data-active{% endif %}>{{ o.label }}</a>{% endfor %}</nav>{% endif %}
  <div class="grid">
    {% for product in products %}
    <article class="card">
      <a class="card__media" href="{{ product.url }}">{% if product.image != "" %}<img src="{{ product.image }}" alt="{{ product.name }}" loading="lazy">{% endif %}</a>
      <a class="card__name" href="{{ product.url }}">{{ product.name }}</a>
      <p class="price">{{ product.sale_price | money }}{% if product.on_sale %} <s>{{ product.price | money }}</s>{% endif %}</p>
      {% if product.available %}<button class="btn btn--block" type="button" data-coco-add-to-cart="{{ product.id }}"{% unless product.has_variants %} data-coco-variant="{{ product.variants.first.id }}"{% endunless %}>أضف للسلة</button>{% else %}<span class="soldout">نفدت الكمية</span>{% endif %}
    </article>
    {% endfor %}
  </div>
  {% if pagination.pages > 1 %}<nav class="pager" aria-label="صفحات المنتجات">{% if pagination.prev_url != "" %}<a href="{{ pagination.prev_url }}">السابق</a>{% endif %}<span>{{ pagination.page }} من {{ pagination.pages }}</span>{% if pagination.next_url != "" %}<a href="{{ pagination.next_url }}">التالي</a>{% endif %}</nav>{% endif %}
</section>`,

		"search": `<section class="container block">
  <h1 class="block__title">نتائج البحث{% if search_query != "" %}: {{ search_query }}{% endif %}</h1>
  <div class="search-page" data-coco-search data-placeholder="ابحث مرة أخرى"></div>
  {% if results.size == 0 %}<p class="empty">لا توجد نتائج. جرّب كلمة أخرى أو <a href="{{ links.products }}">تصفح كل المنتجات</a>.</p>{% endif %}
  {% if pagination.total > 1 %}<nav class="chips" aria-label="ترتيب المنتجات">{% for o in pagination.sort_options %}<a href="{{ o.url }}"{% if o.active %} data-active{% endif %}>{{ o.label }}</a>{% endfor %}</nav>{% endif %}
  <div class="grid">
    {% for product in results %}
    <article class="card">
      <a class="card__media" href="{{ product.url }}">{% if product.image != "" %}<img src="{{ product.image }}" alt="{{ product.name }}" loading="lazy">{% endif %}</a>
      <a class="card__name" href="{{ product.url }}">{{ product.name }}</a>
      <p class="price">{{ product.sale_price | money }}{% if product.on_sale %} <s>{{ product.price | money }}</s>{% endif %}</p>
      {% if product.available %}<button class="btn btn--block" type="button" data-coco-add-to-cart="{{ product.id }}"{% unless product.has_variants %} data-coco-variant="{{ product.variants.first.id }}"{% endunless %}>أضف للسلة</button>{% else %}<span class="soldout">نفدت الكمية</span>{% endif %}
    </article>
    {% endfor %}
  </div>
  {% if pagination.pages > 1 %}<nav class="pager" aria-label="صفحات المنتجات">{% if pagination.prev_url != "" %}<a href="{{ pagination.prev_url }}">السابق</a>{% endif %}<span>{{ pagination.page }} من {{ pagination.pages }}</span>{% if pagination.next_url != "" %}<a href="{{ pagination.next_url }}">التالي</a>{% endif %}</nav>{% endif %}
</section>`,

		"cart":      `<section class="container block"><div data-coco-cart></div></section>`,
		"checkout":  `<section class="container block"><div data-coco-checkout></div></section>`,
		"track":     `<section class="container block"><div data-coco-track></div></section>`,
		"not_found": `<section class="container block empty"><h1>الصفحة غير موجودة</h1><a class="btn" href="{{ links.home }}">العودة للرئيسية</a></section>`,
	},
	ThemeData: map[string]any{},
	Style: `:root{--bg:#fff;--text:#1d1d1f;--muted:#6b6b6b;--line:#e6e6e6;--accent:#0b7a44;--accent-ink:#fff;--radius:10px;--space:8px;
--coco-text:#1d1d1f;--coco-text-2:#333;--coco-muted:#6b6b6b;--coco-faint:#6b6b6b;--coco-accent:#0b7a44;--coco-accent-hover:#08603a;--coco-accent-ink:#fff;--coco-surface:#f6f6f6;--coco-surface-2:#fff;--coco-line:#e6e6e6;--coco-line-soft:#f0f0f0;--coco-line-strong:#c8c8c8;--coco-soft:#f4f4f4;--coco-soft-2:#ececec;--coco-soft-3:#e2e2e2;--coco-danger:#b91c1c;--coco-warn:#92400e;--coco-radius:10px}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);line-height:1.6}
img{max-width:100%;display:block}
a{color:inherit;text-decoration:none}
.container{width:min(1200px,100% - 2*var(--space)*2);margin-inline:auto}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.muted{color:var(--muted)}
.announce{background:var(--text);color:var(--bg);text-align:center;padding:calc(var(--space)*1) var(--space);font-size:14px}
.header{border-bottom:1px solid var(--line);position:sticky;top:0;background:var(--bg);z-index:10}
.header__row{display:flex;align-items:center;gap:calc(var(--space)*2);padding-block:calc(var(--space)*1.5)}
.brand__logo{height:40px;width:auto}
.brand__name{font-size:22px;font-weight:700}
.header__search{flex:1}
[data-coco-search] input{width:100%;min-height:44px;padding-inline:calc(var(--space)*2);border:1px solid var(--line);border-radius:var(--radius);font:inherit}
.header__actions{display:flex;gap:var(--space)}
.icon-btn{position:relative;display:grid;place-items:center;width:44px;height:44px;border-radius:var(--radius)}
.cart-count{position:absolute;inset-block-start:2px;inset-inline-end:2px;min-width:18px;padding-inline:4px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-size:11px;line-height:18px;text-align:center}
.cart-count[data-empty]{display:none}
.icon-btn:hover{background:#f4f4f4}
.cats{display:flex;gap:calc(var(--space)*2.5);overflow-x:auto;font-size:15px;white-space:nowrap}
.cats a{display:inline-flex;align-items:center;min-height:44px}
.cats a:hover{color:var(--accent)}
.hero{display:flex;overflow-x:auto;scroll-snap-type:x mandatory}
.hero__slide{flex:0 0 100%;scroll-snap-align:start}
.hero__slide img{width:100%;aspect-ratio:16/7;object-fit:cover}
.intro{padding-block:calc(var(--space)*8);text-align:center}
.intro h1{font-size:clamp(32px,6vw,56px);line-height:1.15;margin:0 0 var(--space)}
.block{padding-block:calc(var(--space)*5)}
.block__head{display:flex;justify-content:space-between;align-items:baseline}
.block__title{font-size:clamp(22px,3vw,30px);line-height:1.25;margin:0 0 calc(var(--space)*2)}
.grid{display:grid;grid-template-columns:repeat(2,1fr);gap:calc(var(--space)*2)}
@media (min-width:768px){.grid{grid-template-columns:repeat(4,1fr)}}
.card{display:flex;flex-direction:column;gap:var(--space)}
.card__media{position:relative;aspect-ratio:1;border-radius:var(--radius);overflow:hidden;background:#f6f6f6}
.card__media img{aspect-ratio:1;object-fit:cover;width:100%;transition:transform .3s ease}
.card:hover .card__media img{transform:scale(1.04)}
.card__name{font-size:15px}
.price{font-weight:700;margin:0}
.price s{color:var(--muted);font-weight:400;margin-inline-start:var(--space)}
.price--lg{font-size:26px}
.badge{position:absolute;inset-block-start:var(--space);inset-inline-start:var(--space);background:var(--accent);color:var(--accent-ink);font-size:13px;padding:2px 8px;border-radius:999px}
.badge--inline{position:static}
.btn{display:inline-flex;justify-content:center;align-items:center;min-height:44px;padding-inline:calc(var(--space)*3);background:var(--accent);color:var(--accent-ink);border:0;border-radius:var(--radius);font:inherit;font-weight:600;cursor:pointer;transition:opacity .2s}
.btn:hover{opacity:.9}
.btn--block{width:100%}
.soldout,.warn{color:#b45309;font-size:14px}
.cat-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:calc(var(--space)*2)}
@media (min-width:768px){.cat-grid{grid-template-columns:repeat(4,1fr)}}
.cat-card{display:flex;flex-direction:column;gap:var(--space);text-align:center}
.cat-card img{aspect-ratio:4/3;object-fit:cover;border-radius:var(--radius)}
.chips{display:flex;gap:var(--space);overflow-x:auto;margin-bottom:calc(var(--space)*3)}
.chips a[data-active]{border-color:var(--accent);color:var(--accent)}
.pager{display:flex;justify-content:center;align-items:center;gap:calc(var(--space)*2);padding-block:calc(var(--space)*4)}
.pager a{display:inline-flex;align-items:center;min-height:44px;padding-inline:calc(var(--space)*2.5);border:1px solid var(--line);border-radius:var(--radius)}
.chips a{border:1px solid var(--line);border-radius:999px;display:inline-flex;align-items:center;min-height:44px;padding-inline:14px;white-space:nowrap}
.product{display:grid;gap:calc(var(--space)*4);padding-block:calc(var(--space)*4)}
@media (min-width:900px){.product{grid-template-columns:1.1fr 1fr}}
.product__gallery{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;border-radius:var(--radius)}
.product__gallery img{flex:0 0 100%;aspect-ratio:1;object-fit:cover;scroll-snap-align:start}
.product__info h1{font-size:clamp(24px,3vw,34px);line-height:1.2;margin:0 0 var(--space)}
.more{border-top:1px solid var(--line);padding-block:calc(var(--space)*2)}
.more summary{cursor:pointer;font-weight:600}
.policy{white-space:pre-line}
.newsletter{display:flex;flex-wrap:wrap;gap:var(--space);max-width:420px}
.newsletter input{flex:1;min-width:180px;min-height:44px;padding-inline:calc(var(--space)*2);border:1px solid var(--line);border-radius:var(--radius);font:inherit}
.newsletter button{min-height:44px;padding-inline:calc(var(--space)*3);background:var(--accent);color:var(--accent-ink);border:0;border-radius:var(--radius);font:inherit;cursor:pointer}
.newsletter [data-coco-part=newsletter-note]{flex-basis:100%;margin:0;font-size:14px}
.newsletter[data-done] input,.newsletter[data-done] button{display:none}
.offers{display:grid;gap:var(--space);padding-block:calc(var(--space)*3)}
.offer{margin:0;padding:calc(var(--space)*1.5) calc(var(--space)*2);border:1px dashed var(--accent);border-radius:var(--radius);text-align:center}
.offer__code{font-weight:700;letter-spacing:.06em;color:var(--accent)}
.search-page{max-width:480px;margin-bottom:calc(var(--space)*3)}
.empty{color:var(--muted);text-align:center;padding-block:calc(var(--space)*6)}
.footer{border-top:1px solid var(--line);margin-top:calc(var(--space)*6);padding-block:calc(var(--space)*5);font-size:15px}
.footer__grid{display:grid;gap:calc(var(--space)*3)}
@media (min-width:768px){.footer__grid{grid-template-columns:2fr 1fr 1fr}}
.footer__name{font-weight:700;font-size:18px;margin:0 0 var(--space)}
.footer__links{list-style:none;margin:0;padding:0;display:grid;gap:var(--space)}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`,
}
