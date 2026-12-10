package events

import "strings"

// need is the team permission an event family needs; a family not listed is seen by every member
// (its events carry ids and labels only).
var need = map[string]string{
	"order": "orders.view",
	"inbox": "inbox.reply",
}

// Allowed says whether a member with can may see the event.
func Allowed(event string, can func(perm string) bool) bool {
	family, _, _ := strings.Cut(event, ".")
	p, ok := need[family]
	return !ok || can(p)
}
