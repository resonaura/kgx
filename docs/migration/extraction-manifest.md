# Extraction manifest

Source: `resonaura/haus@93580b8fd2dc20f051371cc98596ea3e2214e578` (branch `codex/platform`).
Machine-readable: `tooling/extract/manifest.json`; rerun with
`node tooling/extract/run.ts --haus <haus checkout>` (protected/patched files are skipped unless `--force`).

| Haus path                                                  | KGX path                                                        | Change                                         |
| ---------------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------- |
| `packages/gpui/vendor/gpui`                                | `crates/gpui`                                                   | verbatim (`git archive`); 2 test include paths |
| `packages/gpui/vendor/gpuix`                               | `crates/gpuix`                                                  | verbatim                                       |
| `packages/ui/src/shaders/*.wgsl`, `continuous-corner.glsl` | `packages/graphics/shaders/src/{wgsl,glsl}`                     | verbatim                                       |
| `scripts/` WGSL→GLSL transpiler + compiler                 | `packages/graphics/shaders/src/transpile`, `scripts/compile.ts` | banner; same algorithm                         |
| `packages/ui/src/compiled-shaders.ts`                      | `packages/graphics/shaders/src/generated/compiled.ts`           | regenerated; constants identical               |
| `packages/ui/src/ir/*`                                     | `packages/core/ir/src/*`                                        | banner; shader import → `@kazumigx/shaders`    |
| `packages/ui/src/tokens/controls.ts`                       | `packages/themes/mizu/src/controls.ts`                          | import → `@kazumigx/ir`                        |
| `apps/desktop/scripts/gpui/legacy/*`                       | `packages/hosts/legacy/build/*`                                 | verbatim (still Haus-specific)                 |
| PE verifiers (`verify-pe-*.mjs`, `pe/*`)                   | `packages/hosts/legacy/verify/*`                                | default binary removed; exports path relative  |
| GPUI upstream tooling                                      | `tooling/upstream/*`                                            | verbatim                                       |
| `.github/workflows/gpui-legacy-windows.yml`                | `.github/workflows/legacy-windows.haus-reference.yml`           | reference copy, not active                     |

New (no Haus source): `@kazumigx/effects`, `styles`, `contracts`, `theme`, themes other than Mizu,
`scripts/check-architecture.ts`, `scripts/cargo.ts`.
