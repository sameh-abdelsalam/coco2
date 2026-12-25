package captcha

import (
	"bytes"
	crand "crypto/rand"
	"encoding/base64"
	"image"
	"image/color"
	"image/draw"
	"image/png"
	"math"
	"math/big"
	"math/rand/v2"
)

// The picture (owner's approved look, 2026-12-25): 300 x 150 units, exactly four different shapes
// that never touch each other or the piece's row, and a dashed hole of the piece's own shape.
const (
	width, height = 300, 150
	box           = 44 // every shape fills the same square
	pad           = 2  // room for the piece's white line
	scale         = 2  // pixels per unit, sharp on a phone
	gapFrom       = 60 // past the piece's start, wide so a blind guess rarely lands
	gapTo         = 250
	circleSides   = 40
)

type point struct{ x, y float64 }

// shapes are drawn in the box, from its top left corner.
var shapes = [][]point{
	{{22, 1}, {43, 42}, {1, 42}}, // triangle
	circle(),
	{{2, 2}, {42, 2}, {42, 42}, {2, 42}},                      // square
	{{22, 0}, {44, 22}, {22, 44}, {0, 22}},                    // diamond
	{{11, 3}, {33, 3}, {44, 22}, {33, 41}, {11, 41}, {0, 22}}, // hexagon
	{{22, 1}, {44, 17}, {36, 43}, {8, 43}, {0, 17}},           // pentagon
	{{22, 0}, {28, 15}, {44, 16}, {32, 27}, {36, 43}, {22, 34}, {8, 43}, {12, 27}, {0, 16}, {16, 15}}, // star
}

func circle() []point {
	out := make([]point, circleSides)
	for i := range out {
		sin, cos := math.Sincos(2 * math.Pi * float64(i) / circleSides)
		out[i] = point{22 + 22*cos, 22 + 22*sin}
	}
	return out
}

type palette struct{ ground, soft, strong, hole, piece color.RGBA }

// The platform's colors: dark with lime, light with green.
var (
	dark  = palette{rgb(0x1f2410), rgb(0x39451a), rgb(0x6d8720), rgb(0x000000), rgb(0xc6f432)}
	light = palette{rgb(0xeaf7f0), rgb(0xbfe6d1), rgb(0x6fc79b), rgb(0x0b5e3b), rgb(0x0f9d58)}
	white = rgb(0xffffff)
)

func rgb(v uint32) color.RGBA {
	return color.RGBA{R: uint8(v >> 16), G: uint8(v >> 8), B: uint8(v), A: 255} //nolint:gosec // one byte each
}

// between is a number from a to b out of the system's secure source: one of them is the puzzle's answer.
func between(a, b int) int {
	n, err := crand.Int(crand.Reader, big.NewInt(int64(b-a+1)))
	if err != nil {
		panic(err) // the system's source never fails; without it no secret is safe
	}
	return a + int(n.Int64())
}

// drawing is one picture: the background with its hole, the piece, and where the hole is.
type drawing struct {
	picture, piece string // data addresses
	gap, top       int
}

func render(shape int, bright bool) (drawing, error) {
	c := dark
	if bright {
		c = light
	}
	d := drawing{gap: between(gapFrom, gapTo)}
	band := 4 // the shapes' own rows, which the piece never crosses
	if between(0, 1) == 0 {
		d.top, band = between(4, 10), 58
	} else {
		d.top = between(96, 102)
	}
	img := image.NewRGBA(image.Rect(0, 0, width*scale, height*scale))
	draw.Draw(img, img.Bounds(), image.NewUniform(c.ground), image.Point{}, draw.Src)
	others := rand.Perm(len(shapes)) // #nosec G404 -- the order of the background shapes, not a secret
	i := 0
	for _, s := range others {
		if s == shape || i == 4 {
			continue
		}
		size := float64(between(70, 105)) / 100
		r := 31 * size
		free := int(37 - r)
		at := point{37.5 + float64(i)*75 + float64(between(-free, free)), float64(between(int(math.Ceil(float64(band)+r)), int(float64(band)+88-r)))}
		p := place(shapes[s], at, size, float64(between(0, 359))*math.Pi/180)
		switch {
		case i%2 == 1:
			paint(img, p, color.RGBA{}, c.strong, 3, false)
		case between(0, 1) == 0:
			paint(img, p, c.soft, color.RGBA{}, 0, false)
		default:
			paint(img, p, c.strong, color.RGBA{}, 0, false)
		}
		i++
	}
	center := func(x, y int) point { return point{float64(x) + box/2, float64(y) + box/2} }
	paint(img, place(shapes[shape], center(d.gap, d.top), 1, 0), c.hole, white, 2, true)
	piece := image.NewRGBA(image.Rect(0, 0, (box+2*pad)*scale, (box+2*pad)*scale))
	paint(piece, place(shapes[shape], center(pad, pad), 1, 0), c.piece, white, 2, false)
	var err error
	if d.picture, err = address(img); err != nil {
		return d, err
	}
	d.piece, err = address(piece)
	return d, err
}

// place turns, sizes and moves a shape so the middle of its box sits at a point.
func place(shape []point, at point, size, angle float64) []point {
	sin, cos := math.Sincos(angle)
	out := make([]point, len(shape))
	for i, p := range shape {
		x, y := (p.x-box/2)*size, (p.y-box/2)*size
		out[i] = point{at.x + x*cos - y*sin, at.y + x*sin + y*cos}
	}
	return out
}

// paint fills a shape and draws its line (4 on, 3 off when dashed) with smooth edges. A color with
// no alpha is not drawn.
func paint(img *image.RGBA, p []point, fill, line color.RGBA, thick float64, dashed bool) {
	lo, hi := p[0], p[0]
	for _, q := range p {
		lo = point{min(lo.x, q.x), min(lo.y, q.y)}
		hi = point{max(hi.x, q.x), max(hi.y, q.y)}
	}
	area := image.Rect(int((lo.x-thick)*scale)-1, int((lo.y-thick)*scale)-1, int((hi.x+thick)*scale)+2, int((hi.y+thick)*scale)+2).Intersect(img.Bounds())
	for y := area.Min.Y; y < area.Max.Y; y++ {
		for x := area.Min.X; x < area.Max.X; x++ {
			dist, along, inside := edge(p, point{(float64(x) + 0.5) / scale, (float64(y) + 0.5) / scale})
			signed := dist
			if inside {
				signed = -dist
			}
			blend(img, x, y, fill, 0.5-signed*scale)
			if thick > 0 && (!dashed || math.Mod(along, 7) < 4) {
				blend(img, x, y, line, 0.5-(dist-thick/2)*scale)
			}
		}
	}
}

// edge measures a point against a shape: how far its line is, how far along the line, and inside or not.
func edge(p []point, at point) (dist, along float64, inside bool) {
	dist = math.Inf(1)
	walked := 0.0
	for i, a := range p {
		b := p[(i+1)%len(p)]
		dx, dy := b.x-a.x, b.y-a.y
		length := math.Hypot(dx, dy)
		t := min(1, max(0, ((at.x-a.x)*dx+(at.y-a.y)*dy)/(length*length)))
		if d := math.Hypot(at.x-a.x-t*dx, at.y-a.y-t*dy); d < dist {
			dist, along = d, walked+t*length
		}
		walked += length
		if (a.y > at.y) != (b.y > at.y) && at.x < a.x+(at.y-a.y)*dx/dy {
			inside = !inside
		}
	}
	return dist, along, inside
}

func blend(img *image.RGBA, x, y int, c color.RGBA, cover float64) {
	if c.A == 0 || cover <= 0 {
		return
	}
	k := min(1, cover)
	old := img.RGBAAt(x, y)
	mix := func(a, b uint8) uint8 { return uint8(math.Round(float64(a)*(1-k) + float64(b)*k)) }
	img.SetRGBA(x, y, color.RGBA{R: mix(old.R, c.R), G: mix(old.G, c.G), B: mix(old.B, c.B), A: mix(old.A, c.A)})
}

func address(img image.Image) (string, error) {
	var b bytes.Buffer
	if err := (&png.Encoder{CompressionLevel: png.BestSpeed}).Encode(&b, img); err != nil {
		return "", err
	}
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(b.Bytes()), nil
}
