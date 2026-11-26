package money

import (
	"database/sql/driver"
	"fmt"
)

// Value stores the amount as a whole number of piasters (BIGINT columns named *_piasters).
func (p Piasters) Value() (driver.Value, error) { return int64(p), nil }

// Scan reads a BIGINT piasters column.
func (p *Piasters) Scan(src any) error {
	switch v := src.(type) {
	case int64:
		*p = Piasters(v)
	case int32:
		*p = Piasters(v)
	case nil:
		*p = 0
	default:
		return fmt.Errorf("money: cannot scan %T into Piasters", src)
	}
	return nil
}
