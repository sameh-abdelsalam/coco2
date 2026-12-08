package egypt

import (
	"time"
	_ "time/tzdata" // the zone rules ship inside the binary, so summer time is right on any server
)

// Cairo is every store's time zone: days, dates and "today" are always Cairo days.
var Cairo = func() *time.Location {
	loc, err := time.LoadLocation("Africa/Cairo")
	if err != nil {
		panic(err) // cannot happen with time/tzdata embedded
	}
	return loc
}()
