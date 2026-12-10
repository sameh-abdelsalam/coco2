package mcp

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"

	"coco/services/api/internal/themes"
	"coco/services/api/internal/uploads"
)

// Full-theme tools (owner, 2026-12-09): the AI publishes and rolls back itself, gives the merchant the
// preview link after every save, and on connect tells the merchant what it can do.

func init() {
	str := map[string]any{"type": "string"}
	tools = append(tools,
		tool{"get_started", "Call it FIRST, once, when the merchant connects you. It returns what you can do for this store and ideas to suggest. Tell the merchant in a few short, simple lines in their language what you can do, then ask what they want. While working, suggest one idea from the list when it fits.", obj(map[string]any{})},
		tool{"rollback_design", "Puts the previous design back on the live store (a second call undoes the first). Call it when the merchant asks to go back.", obj(map[string]any{})},
		tool{"rollback_page", "Puts a page's previous published version back. Call it when the merchant asks to go back.", obj(map[string]any{"id": str}, "id")},
		tool{"upload_asset", "Keeps any image or font the design needs (any picture, not only product photos) and returns its address on the store, to use in templates and in CSS url(). Give a public https link; the server downloads and checks it: JPG, PNG, GIF, WebP up to 5 MB and 4000 px; WOFF2, WOFF, TTF, OTF up to 2 MB. SVG is refused. Templates and CSS may only use addresses this tool returns (or the store's own images).", obj(map[string]any{"url": str}, "url")},
	)
}

// askMerchant is the line every save hands the AI for the merchant: the link and three choices.
func askMerchant(previewURL string) string {
	return "قل للتاجر الآن في سطرين بسيطين: هذا رابط المعاينة " + previewURL + " ، وكل شيء محفوظ كمسودة ولم يتغير المتجر. ثم اسأله: أنشر؟ أم تعدّل شيئًا؟ أم نرجع للتصميم السابق؟"
}

// problemsText explains a refused publish to the AI so it fixes the exact parts.
func problemsText(err error) (string, bool) {
	var p *themes.Problems
	if errors.As(err, &p) {
		return "لم يُنشر شيء والمتجر كما هو. أصلح هذه المشكلات، احفظ مرة أخرى، ثم انشر:\n" + asJSON(p.Fields), true
	}
	return "", false
}

// startGuide is what get_started returns: the AI's abilities and ideas the merchant may not know.
func (s *Server) startGuide(ctx context.Context, tid uuid.UUID) map[string]any {
	d, _ := s.designs.Get(ctx, tid)
	_, draftErr := s.designs.GetDraft(ctx, tid)
	products, _ := s.catalog.ListProducts(ctx, tid)
	categories, _ := s.catalog.ListCategories(ctx, tid)
	pages, _ := s.designs.Pages(ctx, tid)
	return map[string]any{
		"store":      s.designs.StoreLink(ctx, tid, s.storeHost),
		"fullTheme":  d.IsFull(),
		"hasDraft":   draftErr == nil,
		"counts":     map[string]int{"products": len(products), "categories": len(categories), "ownPages": len(pages)},
		"howYouWork": "ثيم جديد: get_starter_theme ثم أعد كتابته لهذا المتجر واحفظه بـ save_design. تعديل: edit_design (بحث واستبدال دقيق) أو save_design. افحص كل تغيير بـ render_page قبل إرسال رابط المعاينة. الدليل الكامل في وصف الأدوات وفي /api/v1/ai/llms.txt.",
		"youCan": []string{
			"تبني ثيمًا كاملًا للمتجر من صفحة بيضاء: الإطار والهيدر والفوتر وكل الصفحات (save_design بالمفاتيح layout وheader وfooter وhome وproduct وcategory وproducts وsearch وcart وcheckout وtrack وnot_found).",
			"تعدّل أي جزء بدقة: لون، نص، قسم، ترتيب، صفحة كاملة (edit_design وedit_page)، وتشوف النتيجة الحقيقية قبل التاجر (render_page).",
			"تغيّر شكل فورم الطلب والسلة وإتمام الطلب ليناسب التصميم: الألوان والزوايا ونصوص الأزرار، وتخفي أو ترتب أجزاءه.",
			"تنسخ تصميمًا من صورة يرسلها التاجر.",
			"تضيف أي صفحة وتعدلها وتحذفها: من نحن، اتصل بنا، السياسات، الأسئلة الشائعة، أو أي صفحة (save_page بلا productId).",
			"تعمل صفحة هبوط لمنتج أو حملة بفورم الطلب (save_page مع productId).",
			"تنشر وترجع للنسخة السابقة متى طلب التاجر (publish_design، rollback_design، publish_page، rollback_page).",
		},
		"suggest": []string{
			"صفحة هبوط لأكثر منتج مبيعًا بفورم الطلب مباشرة.",
			"شريط عرض أعلى المتجر بعرض أو شحن مجاني.",
			"عداد تنازلي لعرض محدود (data-coco-countdown).",
			"صفحة أسئلة شائعة عن الشحن والدفع والاسترجاع.",
			"خانة اشتراك في النشرة البريدية في الفوتر (data-coco-newsletter).",
			"شريط عروض بأكواد الخصم التي يظهرها التاجر (offers).",
			"صفحة من نحن تبني ثقة الزبون.",
			"زر واتساب واضح للتواصل.",
			"صفحة هبوط بقصة المنتج: مشكلة ثم حل ثم مميزات ثم آراء ثم فورم الطلب وعرض محدود.",
			"شريط ثقة تحت الهيدر: الدفع عند الاستلام، الشحن لكل المحافظات، الاسترجاع.",
			"زر طلب ثابت أسفل صفحة المنتج على الموبايل.",
			"دليل مقاسات للملابس أو صفحة ضمان للإلكترونيات.",
			"عرض آراء الزبائن وصور المنتج في صفحة المنتج.",
		},
		"rules": "ردودك للتاجر قصيرة وبسيطة بلا كلام تقني. بعد كل حفظ أرسل رابط المعاينة واسأله: أنشر أم تعدّل أم نرجع. لا تنشر إلا بعد موافقته. أي مشكلة في الثيم تمنع النشر كله، والمتجر يبقى على تصميمه الحالي.",
	}
}

// callTheme runs a full-theme tool; handled is false for any other tool.
func (s *Server) callTheme(ctx context.Context, tid uuid.UUID, name string, args []byte) (text string, isErr, handled bool) {
	switch name {
	case "get_started":
		return asJSON(s.startGuide(ctx, tid)), false, true
	case "rollback_design":
		switch err := s.designs.Rollback(ctx, tid); {
		case errors.Is(err, themes.ErrNoDraft):
			return "لا يوجد تصميم سابق للرجوع إليه.", true, true
		case err != nil:
			if msg, ok := problemsText(err); ok {
				return msg, true, true
			}
			return "تعذّر الرجوع، حاول مرة أخرى.", true, true
		}
		return "رجع المتجر للتصميم السابق. قل للتاجر ذلك في سطر واحد.", false, true
	case "upload_asset":
		var a struct {
			URL string `json:"url"`
		}
		_ = json.Unmarshal(args, &a)
		if s.assets == nil {
			return "رفع الملفات غير مفعّل على الخادم بعد. استخدم صور منتجات المتجر، وقل للتاجر إن رفع الصور غير متاح الآن.", true, true
		}
		link, err := s.assets.FromURL(ctx, tid, a.URL)
		if errors.Is(err, uploads.ErrAsset) {
			return err.Error() + " إن تكرر الرفض، اطلب من التاجر رابطًا آخر أو أن يرفع الصورة من لوحة التحكم.", true, true
		}
		if err != nil {
			return "تعذّر حفظ الملف الآن. حاول مرة واحدة أخرى، وإن فشل قل للتاجر إن فيه مشكلة مؤقتة وتابع بدونه.", true, true
		}
		return asJSON(map[string]any{"url": link}), false, true
	case "rollback_page":
		var a struct {
			ID string `json:"id"`
		}
		_ = json.Unmarshal(args, &a)
		if err := s.designs.RollbackPage(ctx, tid, a.ID); err != nil {
			t, e := pageErr(err)
			return t, e, true
		}
		return "رجعت الصفحة لنسختها السابقة. قل للتاجر ذلك في سطر واحد.", false, true
	}
	return "", false, false
}
