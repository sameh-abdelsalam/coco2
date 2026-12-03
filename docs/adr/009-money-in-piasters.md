# ADR-009: Money in integer piasters

- **Status:** in force (`../03_DATABASE_SCHEMA.md` section 1).
- **Decision:** every amount is stored in PostgreSQL as whole piasters in `BIGINT`
  (1 EGP = 100 piasters; columns end in `_piasters` or are documented as such). Sums and splits are
  done in whole numbers in Go. The API answers in pounds for the screens, which show them only through
  `formatMoney` as `ج.م`.
- **Why:** decimal fractions in floating point give wrong cents in sums and refunds; whole numbers
  are exact and fast.
- **Cost:** every conversion at the edges (API in and out, CSV import) must go through the shared
  helpers; a raw division in a new place is a bug.
