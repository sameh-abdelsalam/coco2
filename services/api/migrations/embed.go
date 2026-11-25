package migrations

import "embed"

// FS holds all versioned SQL up/down migration files.
//
//go:embed *.sql
var FS embed.FS
