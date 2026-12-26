package metachannels

import (
	"bytes"
	"encoding/binary"
	"testing"
)

// webmVoice is a recording as Chrome writes it: open-ended Segment and Cluster, one Opus track.
func webmVoice(packets ...[]byte) []byte {
	head := append([]byte("OpusHead"), 1, 1, 0, 0, 0x80, 0xBB, 0, 0, 0, 0, 0)
	el := func(id []byte, data ...byte) []byte {
		size := make([]byte, 2)
		binary.BigEndian.PutUint16(size, uint16(len(data))|0x4000)
		return append(append(append([]byte{}, id...), size...), data...)
	}
	open := []byte{0x01, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF, 0xFF}
	out := el([]byte{0x1A, 0x45, 0xDF, 0xA3}, el([]byte{0x42, 0x82}, []byte("webm")...)...)
	out = append(append(out, 0x18, 0x53, 0x80, 0x67), open...)
	out = append(out, el([]byte{0x16, 0x54, 0xAE, 0x6B}, el([]byte{0xAE}, el([]byte{0x63, 0xA2}, head...)...)...)...)
	out = append(append(out, 0x1F, 0x43, 0xB6, 0x75), open...)
	for _, p := range packets {
		out = append(out, el([]byte{0xA3}, append([]byte{0x81, 0, 0, 0x80}, p...)...)...)
	}
	return out
}

func TestWebmToOgg(t *testing.T) {
	if got := oggCRC(0, []byte("123456789")); got != 0x89A1897F {
		t.Fatalf("crc %08x", got)
	}
	// 120 packets of 20 ms (config 1, one frame), one of them exactly 255 bytes, one longer.
	var packets [][]byte
	for i := range 120 {
		n := 40
		if i == 3 {
			n = 255
		}
		if i == 4 {
			n = 700
		}
		packets = append(packets, append([]byte{1 << 3}, bytes.Repeat([]byte{byte(i)}, n-1)...))
	}
	ogg, err := webmToOgg(webmVoice(packets...))
	if err != nil {
		t.Fatal(err)
	}
	// Read the pages back: whole packets, right checksums, first and last marks, the length.
	var got [][]byte
	var cur []byte
	var granule uint64
	var kinds []byte
	for rest := ogg; len(rest) > 0; {
		n := int(rest[26])
		segs := rest[27 : 27+n]
		size := 27 + n
		for _, s := range segs {
			cur = append(cur, rest[size:size+int(s)]...)
			size += int(s)
			if s < 255 {
				got, cur = append(got, cur), nil
			}
		}
		page := bytes.Clone(rest[:size])
		sum := binary.LittleEndian.Uint32(page[22:])
		clear(page[22:26])
		if oggCRC(0, page) != sum {
			t.Fatalf("page %d checksum", len(kinds))
		}
		granule = binary.LittleEndian.Uint64(page[6:])
		kinds = append(kinds, page[5])
		rest = rest[size:]
	}
	if len(got) != 122 || !bytes.HasPrefix(got[0], []byte("OpusHead")) || !bytes.HasPrefix(got[1], []byte("OpusTags")) {
		t.Fatalf("%d packets", len(got))
	}
	for i, p := range packets {
		if !bytes.Equal(got[i+2], p) {
			t.Fatalf("packet %d changed", i)
		}
	}
	if kinds[0] != 2 || kinds[len(kinds)-1] != 4 || granule != 120*960 {
		t.Fatalf("marks %v length %d", kinds, granule)
	}
	// Broken files are refused, never a crash.
	good := webmVoice(packets[:2]...)
	for i := range good {
		_, _ = webmToOgg(good[:i])
	}
	if _, err := webmToOgg([]byte("<html>")); err == nil {
		t.Fatal("a page passed as a voice")
	}
}

func TestOutgoingFile(t *testing.T) {
	mp4 := append([]byte{0, 0, 0, 24}, "ftypisom0000"...)
	mov := append([]byte{0, 0, 0, 24}, "ftypqt  0000"...)
	jpg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0, 0}
	for _, c := range []struct {
		kind, ext string
		data      []byte
	}{
		{"image", "jpg", jpg}, {"video", "mp4", mp4}, {"audio", "m4a", mp4},
		{"audio", "ogg", append([]byte("OggS"), 0, 2)}, {"audio", "ogg", webmVoice([]byte{8, 1})},
		{"image", "", mp4}, {"image", "", []byte("<html><script>")}, {"video", "", mov}, {"audio", "", jpg}, {"document", "", jpg},
	} {
		f, why := outgoingFile(c.kind, c.data)
		if (why == "") != (c.ext != "") || (why == "" && f.ext != c.ext) {
			t.Errorf("%s: ext %q, refused %q, want %q", c.kind, f.ext, why, c.ext)
		}
	}
}

// Every channel's files are read with their kind, words and place at Meta.
func TestParseMedia(t *testing.T) {
	wa := `{"entry":[{"changes":[{"value":{"metadata":{"phone_number_id":"P"},"messages":[
		{"id":"1","from":"2010","timestamp":"1764900000","type":"image","image":{"id":"M1","caption":"hi"}},
		{"id":"2","from":"2010","timestamp":"1764900000","type":"audio","audio":{"id":"M2","voice":true}}],
		"message_echoes":[{"id":"3","to":"2010","timestamp":"1764900000","type":"document","document":{"id":"M3","filename":"a.pdf"}}]}}]}]}`
	page := `{"entry":[{"id":"PG","messaging":[{"sender":{"id":"C"},"recipient":{"id":"PG"},"timestamp":1764900000000,"message":{"mid":"m",
		"attachments":[{"type":"image","payload":{"url":"https://x/1"}},{"type":"video","payload":{"url":"https://x/2"}}]}},
		{"sender":{"id":"C"},"recipient":{"id":"PG"},"timestamp":1764900000000,"message":{"mid":"n","text":"https://a.b","attachments":[{"type":"fallback"},{"type":"fallback"}]}}]}]}`
	var got []string
	for _, raw := range []string{wa, page} {
		msgs, err := parseWebhook([]byte(raw))
		if err != nil {
			t.Fatal(err)
		}
		for _, m := range msgs {
			got = append(got, m.messageID+" "+m.kind+" "+m.media+" "+m.text+m.fileName)
			if m.kind == "document" && m.text != "" {
				t.Error("a file's name was read as the customer's words")
			}
		}
	}
	want := []string{"1 image M1 hi", "2 audio M2 ", "3 document M3 a.pdf", "m image https://x/1 ", "m:1 video https://x/2 ", "n text  https://a.b"}
	if len(got) != len(want) {
		t.Fatalf("got %q", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("got %q, want %q", got[i], want[i])
		}
	}
}
