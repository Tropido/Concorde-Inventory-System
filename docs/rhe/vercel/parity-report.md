# Parity report

| Area | How it was checked | Result |
| --- | --- | --- |
| Photo straightening output | byte comparison, `warp` vs `warpReference`, 3 quads (unit test) | identical |
| Worker home counts | joined vs two-step query, 3 roles, live read-only | identical (27) |
| Racks page | same queries, run in two chains; page renders with no errors at 4 widths, fr/ar | same content; `notFound()` path unchanged |
| Unit page | same queries, one round trip fewer; renders, no errors | same content |
| KPI values | `KpiTile` now takes numbers and formats them with the same `num()` (fr-FR, 0 decimals) | same text at rest; animates only when the value changes after a refresh |
| Password rule | server check unchanged (`password.length < PASSWORD_MIN` → `weakPassword`, value 10); client shows the same rule | same policy, now visible as you type |
| Translations | keys added only: `common.stepDone`, `settings.passwordRule/passwordOk`, `review.decided/allDone`, `ds.m.*` (fr and ar) | no key removed or renamed |
| Routes, URLs, actions, RLS | untouched | — |
| Visual | before/after screenshots of 20 route × width combinations, `docs/rhe/screens` | intended changes only (design report); same layout, fonts and brand |
| Business writes | not exercised (blocked, see test-manifest.md) | **unverified end to end** |

Known differences, all intended: darker `faint` text and form outlines (contrast fixes), slightly different line heights for small text (now proportional), KPI labels wrap instead of truncating, phone-size inputs use 16 px text, motion as listed in the design report.
