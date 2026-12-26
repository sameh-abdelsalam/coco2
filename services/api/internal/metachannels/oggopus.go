package metachannels

import (
	"bytes"
	"encoding/binary"
	"errors"
)

// Chrome records a voice as Opus inside WebM; WhatsApp takes Opus only inside Ogg. The sound itself
// is the same, so the packets are moved from one container to the other with no conversion.

var errVoice = errors.New("metachannels: not a voice recording")

// WebM elements (Matroska ids) this reads; the ones in webmOpen are entered, any other is skipped.
const (
	webmCodecPrivate = 0x63A2
	webmSimpleBlock  = 0xA3
	webmBlock        = 0xA1
)

var webmOpen = map[uint64]bool{
	0x18538067: true, // Segment
	0x1654AE6B: true, // Tracks
	0xAE:       true, // TrackEntry
	0x1F43B675: true, // Cluster
	0xA0:       true, // BlockGroup
}

// vint reads one variable-length number; keepMark keeps the length bit (element ids have it).
func vint(b []byte, keepMark bool) (v uint64, n int, ok bool) {
	if len(b) == 0 || b[0] == 0 {
		return 0, 0, false
	}
	n = 1
	for mask := byte(0x80); b[0]&mask == 0; mask >>= 1 {
		n++
	}
	if len(b) < n {
		return 0, 0, false
	}
	v = uint64(b[0])
	if !keepMark {
		v &= 1<<(8-n) - 1
	}
	for _, c := range b[1:n] {
		v = v<<8 | uint64(c)
	}
	return v, n, true
}

// webmToOgg rewrites a WebM recording with one Opus track as Ogg Opus.
func webmToOgg(webm []byte) ([]byte, error) {
	var head []byte
	var packets [][]byte
	for rest := webm; len(rest) > 0; {
		id, n, ok := vint(rest, true)
		if !ok {
			return nil, errVoice
		}
		size, m, ok := vint(rest[n:], false)
		if !ok {
			return nil, errVoice
		}
		rest = rest[n+m:]
		if webmOpen[id] { // its size may be "unknown" while recording: its children just follow
			continue
		}
		if size > uint64(len(rest)) {
			return nil, errVoice
		}
		data := rest[:size]
		rest = rest[size:]
		switch id {
		case webmCodecPrivate:
			head = data
		case webmSimpleBlock, webmBlock:
			_, t, ok := vint(data, false)                      // the track number,
			if !ok || len(data) < t+4 || data[t+2]&0x06 != 0 { // then time (2) and flags (1); laced blocks are never recorded
				return nil, errVoice
			}
			packets = append(packets, data[t+3:])
			if len(data) > 60000 {
				return nil, errVoice // no Opus packet is this long, and an Ogg page could not hold it
			}
		}
	}
	if len(head) < 19 || len(head) > 254 || !bytes.HasPrefix(head, []byte("OpusHead")) || len(packets) == 0 {
		return nil, errVoice
	}
	return oggOpus(head, packets), nil
}

// opusSamples is a packet's length at 48 kHz, from its first byte (RFC 6716, 3.1).
func opusSamples(p []byte) uint64 {
	if len(p) == 0 {
		return 0
	}
	config, frames := p[0]>>3, uint64(1)
	switch p[0] & 3 {
	case 1, 2:
		frames = 2
	case 3:
		if len(p) < 2 {
			return 0
		}
		frames = uint64(p[1] & 0x3F)
	}
	switch {
	case config < 12:
		return frames * []uint64{480, 960, 1920, 2880}[config&3]
	case config < 16:
		return frames * []uint64{480, 960}[config&1]
	}
	return frames * []uint64{120, 240, 480, 960}[config&3]
}

// oggOpus writes the Ogg file (RFC 3533, RFC 7845): the head, the tags, then the packets in pages.
func oggOpus(head []byte, packets [][]byte) []byte {
	var out bytes.Buffer
	var seq uint32
	page := func(kind byte, granule uint64, segs, body []byte) {
		h := make([]byte, 27, 27+len(segs))
		copy(h, "OggS")
		h[5] = kind // 2 first, 4 last
		binary.LittleEndian.PutUint64(h[6:], granule)
		binary.LittleEndian.PutUint32(h[14:], 1) // the one stream in the file
		binary.LittleEndian.PutUint32(h[18:], seq)
		h[26] = byte(len(segs))
		h = append(h, segs...)
		binary.LittleEndian.PutUint32(h[22:], oggCRC(oggCRC(0, h), body))
		out.Write(h)
		out.Write(body)
		seq++
	}
	page(2, 0, []byte{byte(len(head))}, head)
	tags := append([]byte("OpusTags"), 4, 0, 0, 0, 'c', 'o', 'c', 'o', 0, 0, 0, 0)
	page(0, 0, []byte{byte(len(tags))}, tags)

	var segs, body []byte
	var at uint64
	for i, p := range packets {
		for n := len(p); ; n -= 255 {
			segs = append(segs, byte(min(n, 255)))
			if n < 255 {
				break
			}
		}
		body = append(body, p...)
		at += opusSamples(p)
		last := i == len(packets)-1
		// About a second a page; the next packet must fit in the 255 pieces a page can name.
		if !last && len(segs) < 50 && len(segs)+len(packets[i+1])/255+1 <= 255 {
			continue
		}
		kind := byte(0)
		if last {
			kind = 4
		}
		page(kind, at, segs, body)
		segs, body = nil, nil
	}
	return out.Bytes()
}

var oggTable = func() (t [256]uint32) {
	for i := range t {
		r := uint32(i) << 24
		for range 8 {
			if r&0x80000000 != 0 {
				r = r<<1 ^ 0x04c11db7
			} else {
				r <<= 1
			}
		}
		t[i] = r
	}
	return t
}()

// oggCRC is Ogg's own checksum: the usual polynomial, not reflected, so hash/crc32 does not fit.
func oggCRC(crc uint32, b []byte) uint32 {
	for _, c := range b {
		crc = crc<<8 ^ oggTable[byte(crc>>24)^c]
	}
	return crc
}
