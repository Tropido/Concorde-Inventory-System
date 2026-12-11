# Decision log

| Date | Decision | By | Basis |
| --- | --- | --- | --- |
| 11/12/2026 | Order: design refresh and RHE together on one branch, RHE measurements first | agent, after recommending design first; the user then asked for both | the two touch different files; measuring first keeps the baseline clean |
| 11/12/2026 | Supabase profile in OPTIMIZE mode, no migration | agent | the database already is Supabase PostgreSQL; the skill forbids inferring a migration |
| 11/12/2026 | No Rust for cut geometry | agent | ADR-1 measurements |
| 11/12/2026 | TS warp kept; Rust warp blocked | agent | ADR-2; toolchain install needs your approval |
| 11/12/2026 | Route skeletons reverted | agent | ADR-4 A/B measurement |
| 11/12/2026 | Design-system board gets a motion specimen section | agent | the existing component reference; lets motion be tested in a browser without writing to the live database |
| 11/12/2026 | No walkthrough, no preview, no commit, no push | agent | each writes or publishes; needs explicit approval |
| 12/12/2026 | Commit, push and preview; walkthrough on the live project; Rust toolchain install | **you** | approved all four |
| 12/12/2026 | Rust/Wasm warp rejected, TS kept | agent | measured: identical bytes, 24–27% slower |

Decisions made without your guidance: the order above; reverting the skeletons; the specimen section; hiding the grey photo placeholder on the racks waiting cards below 380 px; 16 px text in phone-size inputs (to stop iOS Safari zooming the page on focus).

Rejected candidates are listed in architecture.md (ADR-1, 5, 6, 7).
