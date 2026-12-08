package metachannels

import (
	"errors"
	"strconv"
	"strings"
	"testing"
)

// Every copy numbers its slots from 1 without gaps, has an example for each, and a filled message
// carries one parameter per slot and one component per button.
func TestTemplateCopies(t *testing.T) {
	copies := Copies()
	names := map[string]bool{}
	for _, c := range copies {
		if names[c.Name] {
			t.Fatalf("duplicate name %s", c.Name)
		}
		names[c.Name] = true
		if len(c.Name) > 512 || strings.ToLower(c.Name) != c.Name {
			t.Fatalf("bad name %s", c.Name)
		}
		values := map[string]string{"link": "tok", "code": "NOOR10"}
		for i, s := range c.Slots {
			if !strings.Contains(c.Body, "{{"+itoa(i+1)+"}}") {
				t.Fatalf("%s: slot %d missing", c.Name, i+1)
			}
			if example(s) == "" {
				t.Fatalf("%s: no example for %s", c.Name, s)
			}
			values[s] = example(s)
		}
		if strings.HasPrefix(c.Body, "{{") || strings.HasSuffix(c.Body, "}}") {
			t.Fatalf("%s: starts or ends with a slot", c.Name)
		}
		comps, err := c.SendComponents(values)
		if err != nil {
			t.Fatal(err)
		}
		if len(comps) != 1+len(c.Buttons) {
			t.Fatalf("%s: %d components", c.Name, len(comps))
		}
	}
	if len(copies) > 240 {
		t.Fatalf("%d templates: too close to Meta's 250", len(copies))
	}
	c, _ := FindCopy("order_confirm", 3)
	if c.Name != "coco_order_confirm_3" || !strings.Contains(c.Body, "{{4}}") {
		t.Fatalf("order_confirm_3: %s %s", c.Name, c.Body)
	}
	if _, err := c.SendComponents(map[string]string{"name": "x"}); err == nil {
		t.Fatal("missing values must fail")
	}
}

func TestItemLines(t *testing.T) {
	items := make([]string, 13)
	for i := range items {
		items[i] = "x"
	}
	got := ItemLines(items)
	if len(got) != MaxLines || got[MaxLines-1] != "و 4 منتجات أخرى" {
		t.Fatalf("%v", got)
	}
}

func itoa(n int) string { return strconv.Itoa(n) }

func TestReviewOfAndPreviews(t *testing.T) {
	cases := []struct {
		statuses []string
		want     string
	}{
		{[]string{"APPROVED", "APPROVED"}, "APPROVED"},
		{[]string{"APPROVED", ""}, "PENDING"},
		{[]string{"", ""}, "MISSING"},
		{[]string{"APPROVED", "PENDING"}, "PENDING"},
		{[]string{"PENDING", "REJECTED"}, "REJECTED"},
		{[]string{"APPROVED", "PAUSED"}, "PAUSED"},
	}
	for _, c := range cases {
		if got, _ := reviewOf(c.statuses, make([]string, len(c.statuses))); got != c.want {
			t.Errorf("%v: %s, want %s", c.statuses, got, c.want)
		}
	}
	views := templateViews()
	if len(views) != len(Templates) {
		t.Fatalf("%d views", len(views))
	}
	for _, v := range views {
		if strings.Contains(v.Preview, "{") || v.Preview == "" {
			t.Fatalf("%s preview not filled: %q", v.Key, v.Preview)
		}
	}
}

// A template Meta is still reviewing is tried again; a refused or paused one is final.
func TestTemplateNotReadyRetry(t *testing.T) {
	for status, retry := range map[string]bool{"PENDING": true, "": true, "REJECTED": false, "PAUSED": false} {
		var se *sendError
		if err := templateNotReady("coco_x", status, ""); !errors.As(err, &se) || se.Temporary() != retry {
			t.Errorf("%q: retry %v, want %v", status, se != nil && se.Temporary(), retry)
		}
	}
}
