# Data preservation

The authoritative database is the existing Supabase project, unchanged. This work made **no write of any kind**: no migration, no `db push`, no seed, no account creation, no Server Action that changes data. Measurement used only demo-account sign-ins, page loads and SELECT queries.

Full resource table: [platform-contract.md § Data preservation](platform-contract.md#data-preservation). Reconciliation of record counts is not applicable, because no data moved. The one query whose shape changed (units at reception) was checked against the old shape for three roles, with identical counts and rows (parity-report.md).
