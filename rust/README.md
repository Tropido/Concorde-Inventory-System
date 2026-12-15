# Concorde Stock — Rust Hybrid Workspace

Selective, benchmark-driven Rust performance layer (Roadmap V2 §3 + RHE policy).

## Policy

- TypeScript remains the primary web application language (UI, Next.js Server Actions, Supabase integration).
- Rust crates live here for measured, CPU-bound computational workloads and cross-checked parity against TypeScript.
- Every Rust candidate must pass:
  1. 100% output parity with the TypeScript reference implementation
  2. `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`
  3. End-to-end benchmark (including JS↔Wasm bridge, serialization, and memory copies) beating optimized TypeScript by ≥20% before replacing any production hot path (`scripts/bench-hybrid.mjs`).

## Workspace members

- `crates/barcode-core` — ISO/IEC 15417 Code 128B encoder and AZERTY HID normalizer
- `crates/inventory-core` — Batch availability sweep across events and buffer windows
- `crates/cutting-engine` — Exact damage-to-rectangle intersection check and offcut matching
- `wasm/concorde-wasm` — Zero-dependency `wasm32-unknown-unknown` cdylib exposing batch kernels

`warp/` is excluded from the active workspace and preserved solely as ADR-2 evidence (measured 24–27% slower than optimized TS and rejected).

## Commands

```sh
cargo fmt --manifest-path rust/Cargo.toml --check
cargo clippy --manifest-path rust/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path rust/Cargo.toml
cargo build --manifest-path rust/Cargo.toml -p concorde-wasm --target wasm32-unknown-unknown --release
node scripts/bench-hybrid.mjs
```
