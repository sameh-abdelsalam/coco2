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
		// Meta counts markup and punctuation around a slot as part of it (subcode 2388299).
		if strings.HasPrefix(c.Body, "{{") || strings.HasSuffix(strings.TrimRight(c.Body, "*_~.،! "), "}}") {
			t.Fatalf("%s: starts or ends with a slot", c.Name)
		}
		// Reply buttons must sit together (subcode 2388158).
		kinds := ""
		for _, b := range c.Buttons {
			if b.Kind == BtnReply {
				kinds += "r"
			} else {
				kinds += "c"
			}
		}
		if strings.Contains(kinds, "rcr") || strings.Contains(kinds, "crc") {
			t.Fatalf("%s: reply buttons apart: %s", c.Name, kinds)
		}
		comps, err := c.SendComponents(values)
		if err != nil {
			t.Fatal(err)
		}
		if len(comps) != 1+len(c.Buttons) {
			t.Fatalf("%s: %d components", c.Name, len(comps))
		}
	}
	if len(copies) != len(Templates) {
		t.Fatalf("%d templates for %d messages", len(copies), len(Templates))
	}
	c, _ := FindCopy("order_confirm")
	if c.Name != "coco_order_confirm" || !c.Items || !strings.Contains(c.Body, "*المنتجات:* {{4}}\n\n") {
		t.Fatalf("order_confirm: %s %s", c.Name, c.Body)
	}
	if _, err := c.SendComponents(map[string]string{"name": "x"}); err == nil {
		t.Fatal("missing values must fail")
	}
}

func TestItemsText(t *testing.T) {
	cases := []struct {
		n    int
		want string
	}{
		{1, "a1"},
		{3, "a1 • a2 • a3"},
		{4, "a1 • a2 • a3 ومنتج آخر"},
		{13, "a1 • a2 • a3 و 10 منتجات أخرى"},
	}
	for _, c := range cases {
		items := make([]string, c.n)
		for i := range items {
			items[i] = "a" + itoa(i+1)
		}
		if got := ItemsText(items); got != c.want {
			t.Fatalf("%d items: %q", c.n, got)
		}
		// Meta refuses line breaks, tabs and long runs of spaces inside a value.
		if strings.ContainsAny(ItemsText(items), "\n\t") {
			t.Fatal("break in value")
		}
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

func TestMessageTitle(t *testing.T) {
	if messageTitle("coco_order_confirm") != "طلب التأكيد (الدفع عند الاستلام)" ||
		messageTitle("coco_m_order_confirm_pay_v3") != "طلب التأكيد مع الدفع المقدم" ||
		messageTitle("coco_other") != "coco_other" || reasonText("INVALID_FORMAT") == "INVALID_FORMAT" {
		t.Fatal("titles")
	}
	for _, d := range Templates {
		if d.Title == "" {
			t.Fatalf("%s has no title", d.Key)
		}
	}
}

// A value typed over two lines (an address, a product name) is cleaned, not refused by Meta.
func TestSendComponentsCleansValues(t *testing.T) {
	c, _ := FindCopy("order_confirm")
	values := map[string]string{"link": "tok", "code": "NOOR10"}
	for _, s := range c.Slots {
		values[s] = example(s)
	}
	values["address"] = "12 شارع التحرير\\nالدقي،\\t  الجيزة"
	comps, err := c.SendComponents(values)
	if err != nil {
		t.Fatal(err)
	}
	body := comps[0]["parameters"].([]map[string]string)
	for _, p := range body {
		if strings.ContainsAny(p["text"], "\\n\\t") || strings.Contains(p["text"], "  ") {
			t.Fatalf("unclean value %q", p["text"])
		}
	}
}
