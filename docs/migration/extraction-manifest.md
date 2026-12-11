# Extraction manifest

Source: `resonaura/haus@f66ab5a1bb1a2f8a4662bf8be8441a533eb6c75d` (Haus `main`; the same tree as
the former `d77fe0d7` on `codex/platform`, renamed when its message was cleaned on 2026-12-10).
Machine-readable: `tooling/extract/manifest.json`; rerun with
`node tooling/extract/run.ts --haus <haus checkout>` (protected/patched files are skipped unless `--force`).

| Haus path                                                  | KGX path                                                        | Change                                                   |
| ---------------------------------------------------------- | --------------------------------------------------------------- | -------------------------------------------------------- |
| `packages/gpui/vendor/gpui`                                | `crates/engine/runtime`                                         | test include paths; single-threaded web platform         |
| `packages/gpui/vendor/gpuix`                               | `crates/engine`                                                 | browser build, backend preference, and lockfile rewrites |
| `packages/ui/src/charts`                                   | `packages/components/charts/src`                                | workspace imports and neutral stats shapes               |
| `packages/ui/src/canvas`                                   | `packages/components/canvas/src`                                | workspace imports; optional Three.js peer                |
| `packages/ui/src/shaders/*.wgsl`, `continuous-corner.glsl` | `packages/graphics/shaders/src/{wgsl,glsl}`                     | verbatim                                                 |
| `scripts/` WGSL→GLSL transpiler + compiler                 | `packages/graphics/shaders/src/transpile`, `scripts/compile.ts` | banner; same algorithm                                   |
| `packages/ui/src/compiled-shaders.ts`                      | `packages/graphics/shaders/src/generated/compiled.ts`           | regenerated; constants identical                         |
| `packages/ui/src/ir/*`                                     | `packages/core/ir/src/*`                                        | banner; shader import → `@kgx/shaders`                   |
| `packages/ui/src/tokens/controls.ts`                       | `packages/themes/mizu/src/controls.ts`                          | import → `@kgx/ir`                                       |
| `apps/desktop/scripts/gpui/legacy/*`                       | `packages/hosts/legacy/build/*`                                 | Haus reference build with localized engine names         |
| PE verifiers (`verify-pe-*.mjs`, `pe/*`)                   | `packages/hosts/legacy/verify/*`                                | default binary removed; exports path relative            |
| GPUI upstream tooling                                      | `tooling/upstream/*`                                            | verbatim                                                 |
| `.github/workflows/gpui-legacy-windows.yml`                | `docs/migration/references/legacy.yml`                          | reference copy, not active                               |

New (no Haus source): `@kgx/effects`, `styles`, `contracts`, `theme`, themes other than Mizu,
`scripts/check-architecture.ts`, `scripts/cargo.ts`.

The extractor applies local engine names after per-entry rewrites. Source paths
and preserved Haus reference snapshots retain their original upstream names.
