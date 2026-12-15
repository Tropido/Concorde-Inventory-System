# Parity report (V1.2)

| Area | How it was checked | Result |
| --- | --- | --- |
| Availability TS vs Rust/Wasm | 1,000 item types × 5,000 bookings (including negative shortages & per-type buffer days) in `scripts/bench-hybrid.mjs` | **100% identical** (`assert.deepEqual`; caught and fixed a `.max(0)` clamp mismatch during verification) |
| Offcut matching TS vs Rust/Wasm | 10,000 material pieces (with rotation & thickness filtering) in `scripts/bench-hybrid.mjs` | **100% identical** (`assert.deepEqual`) |
| Code 128B TS vs Rust | ISO/IEC 15417 mod-103 checksum, symbol count & module width (`lib/barcode.test.ts` + `barcode-core` tests) | **100% identical** |
| AZERTY HID normalization TS vs Rust | `CE)CHR)ààà'&é` → `CE-CHR-000412` (`lib/scan.test.ts` + `barcode-core` + Settings test bench in Playwright) | **100% identical** |
| Catalogue CSV import/export | Comma & semicolon (FR Excel), BOM, quotes, comma decimals, validation rules (`lib/catalog-csv.test.ts`) | **PASS** (4/4 test suites) |
| Photo straightening output | Byte comparison, `warp` vs `warpReference`, 3 quads (`lib/homography.test.ts`) | **100% identical** |
| Existing motion, typography & a11y | `scripts/ui-interactions.mjs` (3 roles, FR & AR, reduced motion) | **36/36 PASS** (zero known regressions) |
| New V1.2 UI routes & modals | `scripts/verify-v12.mjs` (Catalogue Grid/Table/Search/Modals, Labels QR+Code128, Unit Detail, Settings Scanner Diagnostics, 320–1440 px FR & AR RTL) | **19/19 PASS** (0 page errors, 0 overflow) |
| Routes, URLs, Auth, RLS, existing Server Actions | `next build` route table + untouched existing actions & live DB policies | **Preserved** (zero breaking changes; `createItemType`, `updateItemType`, `createCategory`, `updateCategory`, `importItemTypes` added using existing `can_manage()` RLS) |
| Write-path E2E tests on live DB | Not executed against production DB to protect append-only records | **BLOCKED (awaiting isolated staging DB)** |
