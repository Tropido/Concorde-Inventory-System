# Data preservation

The authoritative database is the existing Supabase project, unchanged in schema and policies. **Addendum 12/12/2026:** with your approval, `scripts/walkthrough.mjs` ran once against it and added the usual demo records (event EVT-2026-009, its movements, inspections, a cut, and a replacement demo user). That is the project's standard end-to-end check, not part of the code change. Apart from that run, this work made **no write**: no migration, no `db push`, no seed, no account creation, no Server Action that changes data. Measurement used only demo-account sign-ins, page loads and SELECT queries.

Full resource table: [platform-contract.md § Data preservation](platform-contract.md#data-preservation). Reconciliation of record counts is not applicable, because no data moved. The one query whose shape changed (units at reception) was checked against the old shape for three roles, with identical counts and rows (parity-report.md).
