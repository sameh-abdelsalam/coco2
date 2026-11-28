# Plan: professional printing for every paper size and printer (2026-11-28)

> **Status:** Done 2026-11-28. Owner: professional printing that suits every size and
> printer; a trusted open-source project is fine.

## Decisions

- Barcode: JsBarcode (MIT, widely used) for a Code 128 barcode that every courier scanner reads,
  next to the QR code (`qrcode`, already installed) that phones read.
- Printing stays the browser's own print (works with every installed printer, thermal or office,
  and "Save as PDF"), through a hidden frame instead of a popup (never blocked).
- Paper sizes the merchant picks once per device (remembered on that device, since the printer is
  the device's): thermal 4x6 in (100x150 mm), thermal 100x100 mm, A6, A5, A4 with 4 waybills per
  page, and the 80 mm receipt roll. The courier sheet: A4 portrait, A4 landscape or 80 mm roll.
- Exact sizes with `@page size`, millimetres everywhere, black only (thermal printers), no page
  break inside a waybill, text that shrinks to fit long addresses.

## Progress log (updated after every step; read this first when resuming)

- 2026-11-28: plan written. Next: add JsBarcode, paper sizes, hidden-frame printing, print dialog.
- 2026-11-28: done: `lib/print/` (paper.ts, frame.ts, waybill.ts with JsBarcode + QR, courier-sheet.ts), `PrintPaperPrompt`. Checked in the browser: all 6 waybill sizes and 3 sheet sizes build the right pages.
