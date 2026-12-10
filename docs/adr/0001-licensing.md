# ADR 0001 — Licensing

Status: **proposed — awaiting owner decision**

## Context

Haus is `GPL-3.0-or-later`. The extracted TypeScript packages and `gpui_windows_legacy`,
`host-legacy`, `zlog`, `ztracing`, `ztracing_macro` are GPL-3.0-or-later. Upstream GPUI is
dual-licensed (Apache-2.0 / GPL), the inherited GPUIX binding is Apache-2.0. A permissive license (Apache-2.0)
is preferred for adoption but requires the owner to relicense their own contributions and cannot
cover GPL third-party code.

## Decision (interim)

All KGX packages declare `GPL-3.0-or-later` and are `private: true`. Third-party license files are
preserved in `crates/`. No relicensing happens without explicit owner approval.

## Consequences

Before public source push or npm publication: owner decides on relicensing their code, GPL crates
are either kept GPL (with clear boundaries) or replaced, and `THIRD_PARTY_NOTICES.md` is generated.
