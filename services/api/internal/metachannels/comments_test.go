package metachannels

import "testing"

func TestParseComments(t *testing.T) {
	page := `{"object":"page","entry":[{"id":"P1","changes":[
		{"field":"feed","value":{"item":"comment","verb":"add","comment_id":"C1","post_id":"P1_9","parent_id":"P1_9","message":"بكام ده","from":{"id":"U1"}}},
		{"field":"feed","value":{"item":"comment","verb":"add","comment_id":"C2","post_id":"P1_9","parent_id":"C1","message":"reply in thread","from":{"id":"U2"}}},
		{"field":"feed","value":{"item":"comment","verb":"add","comment_id":"C3","post_id":"P1_9","message":"our own","from":{"id":"P1"}}},
		{"field":"feed","value":{"item":"comment","verb":"edited","comment_id":"C4","post_id":"P1_9","message":"edit","from":{"id":"U3"}}},
		{"field":"feed","value":{"item":"reaction","verb":"add","post_id":"P1_9","from":{"id":"U4"}}}]}]}`
	got, err := parseComments([]byte(page))
	if err != nil || len(got) != 1 || got[0].commentID != "C1" || got[0].postID != "P1_9" || got[0].channelExternalID != "P1" || got[0].instagram {
		t.Fatalf("page: %+v %v", got, err)
	}
	ig := `{"object":"instagram","entry":[{"id":"IG1","changes":[
		{"field":"comments","value":{"id":"K1","text":"price?","from":{"id":"V1"},"media":{"id":"M7"}}},
		{"field":"comments","value":{"id":"K2","text":"thread","parent_id":"K1","from":{"id":"V2"}}},
		{"field":"comments","value":{"id":"K3","text":"self","from":{"id":"IG1"}}}]}]}`
	got, err = parseComments([]byte(ig))
	if err != nil || len(got) != 1 || got[0].commentID != "K1" || got[0].postID != "M7" || !got[0].instagram {
		t.Fatalf("instagram: %+v %v", got, err)
	}
	wa := `{"object":"whatsapp_business_account","entry":[{"id":"W","changes":[{"field":"messages","value":{}}]}]}`
	if got, _ := parseComments([]byte(wa)); len(got) != 0 {
		t.Fatalf("whatsapp body gave comments: %+v", got)
	}
}

func TestCommentRuleMatches(t *testing.T) {
	r := commentRule{Words: "بكام، السعر، الشحن\nPrice"}
	for text, want := range map[string]bool{"عايز اعرف بكام": true, "PRICE please": true, "جميل": false, "السعر كام": true,
		"السعــر؟": true, "الشحنه بكام": true, "إيه السعر": true} {
		if r.matches(text) != want {
			t.Fatalf("%q: want %v", text, want)
		}
	}
	if !(commentRule{Words: " , "}).matches("anything") {
		t.Fatal("no words must match every comment")
	}
}
