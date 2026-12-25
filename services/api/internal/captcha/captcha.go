// Package captcha is coco's own check at the order button (owner 2026-12-25): the buyer slides a
// piece into the empty place of a picture. Only an order the review doubts meets it
// (orders/review.go), and failing it never refuses an order. The right place stays on the server.
// shortcut: a bot written for these pictures can find the hole, and blind guessing passes under half
// the carts, so a pass lifts weak signs only (orders/review.go) and is never the only layer.
package captcha

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"math/bits"
	"time"

	"github.com/redis/go-redis/v9"
)

const (
	lives      = 2 * time.Minute
	passLives  = 10 * time.Minute // from the right answer to the order
	countLives = time.Hour
	tries      = 3  // on one picture
	pictures   = 4  // for one cart in an hour: three to fail and one to change
	near       = 4  // units off the right place still counts
	workBits   = 14 // about 16,000 hashes: a blink for one buyer, a cost for a script's thousands
)

var (
	// ErrEnough: this cart had all its pictures; its order goes on to the review.
	ErrEnough = errors.New("captcha: no more pictures for this cart")
	// ErrGone: the picture ended, was used, or belongs to another cart.
	ErrGone = errors.New("captcha: the picture ended")
)

// Checker keeps the pictures in Redis, so any server can check another's.
type Checker struct{ rdb *redis.Client }

func New(rdb *redis.Client) *Checker { return &Checker{rdb: rdb} }

// Puzzle is what the browser gets: never the right place.
type Puzzle struct {
	ID       string `json:"id"`
	Picture  string `json:"picture"`
	Piece    string `json:"piece"`
	Top      int    `json:"top"`
	WorkBits int    `json:"workBits"`
}

// Answer is one try. Left is the tries still open on this picture; none asks for a new one.
type Answer struct {
	Passed bool `json:"passed"`
	Left   int  `json:"left"`
}

// Picture makes a new picture for a cart («<tenant>:<cart>»). Two in a row never have the same shape.
func (c *Checker) Picture(ctx context.Context, cart string, bright bool) (Puzzle, error) {
	key := "captcha:count:" + cart
	n, err := c.rdb.Incr(ctx, key).Result()
	if err != nil {
		return Puzzle{}, err
	}
	if err := c.rdb.Expire(ctx, key, countLives).Err(); err != nil {
		return Puzzle{}, err
	}
	if n > pictures {
		return Puzzle{}, ErrEnough
	}
	start := sha256.Sum256([]byte(cart))
	d, err := render((int(start[0])+int(n))%len(shapes), bright)
	if err != nil {
		return Puzzle{}, err
	}
	var raw [16]byte
	if _, err := rand.Read(raw[:]); err != nil {
		return Puzzle{}, err
	}
	id := hex.EncodeToString(raw[:])
	if _, err := c.rdb.TxPipelined(ctx, func(p redis.Pipeliner) error {
		p.HSet(ctx, "captcha:"+id, "cart", cart, "gap", d.gap)
		p.Expire(ctx, "captcha:"+id, lives)
		return nil
	}); err != nil {
		return Puzzle{}, err
	}
	return Puzzle{ID: id, Picture: d.picture, Piece: d.piece, Top: d.top, WorkBits: workBits}, nil
}

// answer counts the try and uses the picture up in one step, so two answers at once never both pass.
var answer = redis.NewScript(`local c = redis.call('HMGET', KEYS[1], 'cart', 'gap')
if c[1] ~= ARGV[1] then return -2 end
if math.abs(tonumber(ARGV[2]) - tonumber(c[2])) <= tonumber(ARGV[3]) then
  redis.call('DEL', KEYS[1])
  redis.call('SET', KEYS[2], 1, 'EX', ARGV[5])
  return -1
end
local left = tonumber(ARGV[4]) - redis.call('HINCRBY', KEYS[1], 'tries', 1)
if left <= 0 then redis.call('DEL', KEYS[1]) end
return left`)

// Check says whether the piece sits in its place. nonce is the browser's small calculation.
func (c *Checker) Check(ctx context.Context, cart, id string, x int, nonce string) (Answer, error) {
	if len(id) != 32 || len(nonce) > 20 || !worked(id, nonce) {
		return Answer{}, ErrGone
	}
	got, err := answer.Run(ctx, c.rdb, []string{"captcha:" + id, "captcha:pass:" + cart}, cart, x, near, tries, int(passLives.Seconds())).Int()
	switch {
	case err != nil:
		return Answer{}, err
	case got == -2:
		return Answer{}, ErrGone
	}
	return Answer{Passed: got == -1, Left: max(0, got)}, nil
}

// Passed says the cart's buyer solved a picture a moment ago.
func (c *Checker) Passed(ctx context.Context, cart string) (bool, error) {
	n, err := c.rdb.Exists(ctx, "captcha:pass:"+cart).Result()
	return n > 0, err
}

// worked: SHA-256 of "<id>:<nonce>" starts with workBits zero bits.
func worked(id, nonce string) bool {
	sum := sha256.Sum256([]byte(id + ":" + nonce))
	return bits.LeadingZeros16(uint16(sum[0])<<8|uint16(sum[1])) >= workBits
}
