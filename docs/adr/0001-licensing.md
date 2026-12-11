# ADR 0001 — Licensing

Status: **accepted** (owner decision, 2026-12-10)

## Context

KazumiGX came out of Haus, which is `GPL-3.0-or-later`, so its TypeScript packages,
`kgx_windows_legacy` and `host-legacy` were GPL. They are the owner's own code. The engine runtime
is GPUI from Zed (Apache-2.0) and the GPUIX binding (Apache-2.0). Three runtime crates, `zlog`,
`ztracing` and `ztracing_macro`, were GPL in Zed when KGX was based on it; Zed relicensed them to
Apache-2.0 in zed#63573 (2026-09-01).

A GPL framework obliges every application built on it to be GPL. That rules out closed and
commercial applications and most users of the planned Python, C#, Go and C++ toolkits.

## Decision

KazumiGX is licensed under the Apache License, Version 2.0, from the first release after
0.1.0-alpha.1. The owner relicensed their own code; the three Zed crates follow zed#63573. The
root `LICENSE`, every package and crate manifest, and every SPDX header say `Apache-2.0`.
Upstream notices stay (`crates/engine/runtime/NOTICE.md`, `THIRD_PARTY_NOTICES.md`, each
`LICENSE`).

## Consequences

- Applications on KGX can use any licence. Haus and ResoStage stay `GPL-3.0-or-later`;
  Apache-2.0 is compatible with GPLv3, so they keep using KGX.
- 0.1.0-alpha.0 and 0.1.0-alpha.1 remain GPL-3.0-or-later as published.
- No GPL code enters KGX. The Linux Touch Bar module drives a separately installed GPL program
  through its public API and copies none of it; haptics used GPL code only as a protocol
  reference.
- Dependency licences are audited in K8.8.
