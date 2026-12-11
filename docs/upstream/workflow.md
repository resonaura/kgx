# Upstream intelligence

KGX's engine descends from GPUI (Zed) and GPUIX. Upstream is a source of engineering knowledge,
not KGX's architect: each change is judged on its own, and KGX keeps its own renderers, layout
retention, shader and material pipeline, platform modules and legacy targets.

## Sources and checkpoints

`docs/upstream/ledger.json` is the machine-readable record, checked by
`tooling/upstream/upstream.test.ts`.

| Source  | Repository            | Followed             | Notes                                                                                           |
| ------- | --------------------- | -------------------- | ----------------------------------------------------------------------------------------------- |
| `gpui`  | `zed-industries/gpui` | everything           | Primary. Holds Zed's GPUI history; Zed itself takes GPUI from here since zed#68052 (2026-12-09) |
| `zed`   | `zed-industries/zed`  | `crates/gpui*` paths | Cross-check for changes made in Zed before the move                                             |
| `gpuix` | `remorses/gpuix`      | everything           | Node/WASM bindings, React reconciler, automation                                                |

Each source has three checkpoints:

- `base`: the revision KGX descends from (the KGX runtime is zed `1d7e5f1d`, 2026-08-26, which is
  gpui `a6252328`), or where tracking began.
- `lastReviewed`: every change on the followed paths up to here has a decision, either as a
  ledger entry or skipped as noise (docs, CI of upstream products, Zed-only crates).
- `lastIntegrated`: every `ADOPTED` or `ADAPTED` change up to here is in KGX.

An entry may be ahead of both checkpoints (a change ported out of order); the checkpoints only
move once everything before them is settled. The same change in several sources is one entry
with `mirrors`; the scanner skips it everywhere by its pull request link.

## A run

1. `node tooling/upstream/scan.ts [--source gpui] [--limit 50]` lists commits after
   `lastReviewed` that no entry covers. It only reads GitHub (through `gh`).
2. For each commit, oldest first, read the pull request, its diff and linked issues, not just
   the title. Find the KGX counterpart (`crates/engine/runtime/crates/kgx*`,
   `crates/engine/packages/*`); names differ (`gpui_*` → `kgx_*`, `GpuiX*` → `Kgx*`).
3. Decide: `ADOPTED`, `ADAPTED`, `ALREADY IMPLEMENTED`, `SUPERSEDED BY KGX`, `REJECTED`,
   `DEFERRED`, `NOT APPLICABLE`, `NEEDS REVIEW`, `BLOCKED`. Categories: `SECURITY`,
   `PERFORMANCE`, `MEMORY`, `BUGFIX`, `RENDERING`, `TEXT SYSTEM`, `LAYOUT`, `PLATFORM`,
   `ACCESSIBILITY`, `API`, `ARCHITECTURE`, `TOOLING`, `DEPENDENCY`, `LICENSE`.
4. Record an entry for anything that is not noise, with what it changes, how it meets KGX's
   code, the decision and why. Noise gets no entry; it is covered by moving `lastReviewed`.
5. Port `ADOPTED`/`ADAPTED` changes as their own commits: keep KGX's behaviour where it is
   better, add the upstream tests that apply, run `pnpm rust:check` and the crate tests, and
   measure performance claims with KGX's own benchmarks (`crates/kgx_platform/benches`),
   before and after on the same machine. Fill `kgxFiles`, `tests`, `benchmarks`, set `state` to
   `done`.
   Benchmark consumers use `kgx_platform/bench-support` (`bench` remains an alias).
   Run `pnpm bench:check` to reject `test-support` in the resolved normal/build dependency
   graph. Run benchmark/profiler Rust unit tests with `-- --test-threads=1`: tracing state
   and frame-event collection are process-global, so these suites interfere in parallel.
6. Move `lastReviewed` (and `lastIntegrated` when everything up to it is in) to the last commit
   settled, and run `pnpm exec vitest run tooling/upstream`.

## Rules

- Never reset, rebase or merge upstream wholesale into KGX, and never bump Rust, wgpu, Metal,
  Windows or other dependencies as a side effect. A dependency change is its own entry with a
  check of the legacy targets (`kgx_windows_legacy`, `packages/hosts/legacy`).
- Do not undo a KGX optimisation to match upstream. When upstream solved the same problem,
  compare and record the difference (`ALREADY IMPLEMENTED` or `SUPERSEDED BY KGX`).
- Upstream benchmark numbers are claims about upstream. Only KGX measurements go into
  `benchmarks`; write "not measured" otherwise.
- Licences: GPUI crates are Apache-2.0, as are the KGX engine crates that adapt them. Keep
  upstream copyright notices in adapted files; anything under another licence, or a change of a
  crate's licence, is `NEEDS REVIEW` for the owner.
- Architecture changes, public API breaks and licence questions get `ownerReview` and wait for
  the owner. No publishing, pushing, or contact with upstream teams from a run.
- A KGX improvement that would help upstream can be noted in the entry for the owner to decide;
  nothing is sent upstream without the owner's approval.
