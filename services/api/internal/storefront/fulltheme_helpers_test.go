package storefront

import (
	"context"

	"github.com/google/uuid"

	"coco/services/api/internal/themes"
)

// fullTheme is a complete full theme whose home page is home (tests only).
func fullTheme(home string) themes.Design {
	return themes.Design{Slug: "ai", ThemeData: map[string]any{}, Sections: map[string]string{
		"layout":   `<div>{{ content_for_header }}<main>{{ content_for_page }}</main>{{ content_for_footer }}</div>`,
		"home":     home,
		"product":  `<h1>{{ product.name }}</h1><button data-coco-add-to-cart="{{ product.id }}">buy</button>`,
		"category": `<h1>{{ category.name }}</h1>`,
		"cart":     `<div data-coco-cart></div>`,
		"checkout": `<div data-coco-checkout></div>`,
		"track":    `<div data-coco-track></div>`,
	}}
}

// homePage is the store's home of its full theme (preview "" for the live one).
func (s *Service) homePage(ctx context.Context, tid uuid.UUID, preview string) PageResult {
	r, _ := s.Page(ctx, tid, themes.Ask{Page: "home"}, preview)
	return r
}
