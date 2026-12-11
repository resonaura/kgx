# Preservation contract

What the extraction must keep exactly, and how each item is proven.

| Item                                                                                                        | Rule                                                                              | Evidence                                                                                                   |
| ----------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| KazumiGX runtime and bindings (`crates/`)                                                                   | source pinned to Haus `f66ab5a1`; no rebase/reset onto upstream                   | `UPSTREAM.json`; test include paths and browser adaptations listed below                                   |
| Rust toolchain 1.98.1, linkers, CRT shims, compiler flags                                                   | unchanged                                                                         | `rust-toolchain.toml` copied byte-for-byte                                                                 |
| Win95 / Win2K / XP legacy build                                                                             | scripts copied; PE verifiers runnable from new path                               | `verify-pe-win95`, `verify-pe-xp --target win2k-i586` PASS on Haus binaries                                |
| Shader wire ids `haus.liquid-glass.v1`, `haus.glass-rim.v1`, `haus.progressive-blur.v1`, `haus.gradient.v1` | kept; `kgx.*` are aliases                                                         | `effects.test.ts`; compositor matches unchanged                                                            |
| Liquid Glass / GlassRim / progressive blur math                                                             | canonical WGSL unchanged; generated constants synchronized with canonical sources | `compile:check`; `drift.test.ts` (native binding copy); `kgx_windows_legacy` tests read the canonical WGSL |
| Style IR (`UiStyleSpec`, materials, palettes, SDF/nine-slice)                                               | extracted with header-only changes                                                | `ir/test/baseline.test.ts` vs `fixtures/baseline.json` (mutation-checked)                                  |
| Mizu visuals                                                                                                | materials for 16 palette × appearance × transparency combos equal Haus            | `mizu.test.ts` vs `fixtures/materials.json`                                                                |

## Intentional changes

- KazumiGX owns the JavaScript packages, Rust binding, native binaries, and
  wire names that were previously named for GPUI and GPUIX. The upstream name remains
  in attribution and the extraction metadata.

- Browser WASM builds use single-threaded GPUI by default. The browser build script
  supplies its target flags per invocation. The vendored desktop and threaded Cargo
  configurations are preserved.
- GPUIX browser initialization accepts an explicit WebGPU or WebGL2 preference.

- `pal8_tests.rs`, `liquid_glass_tests.rs`: `include_str!` paths now point to
  `packages/graphics/shaders/src/wgsl` (they previously reached into Haus `packages/ui`). Protected
  from re-extraction by `tooling/extract/manifest.json#protect`.
- File banners: `Haus — A thoughtful home.` → `KazumiGX.` (originally developed as part of Haus).
- PE verifiers no longer default to a Haus build path; pass a binary or set `KAZUMIGX_LEGACY_BINARY`.
- `packages/hosts/legacy/build` is still Haus-specific (product names, NSIS script) and not yet
  generalized.

## Legacy toolchain identifiers

The legacy Windows build keeps Haus-named internal contracts shared with
`crates/engine/packages/host-legacy`: the custom target triples (`i586-haus-*`, files in
`host-legacy/targets/`), the `HAUS_*` linker, dlltool and sysroot variables read by `build.rs`
and the rustc wrappers, the QuickJS `__hausRequire` global and the embedded
`haus-legacy-bundle.js` name. They are not user-visible. Rename them only as one coordinated
change verified by a full legacy build and the Win95/Win2K/XP VM checks. Product identity
(names, installer, registry, release URLs) is configurable through `--product`.

The Liquid Glass source hash in the DOM preservation fixture reflects the
localized shader comments. The four affected fixture signatures retain the
original material parameters and wire identifier.
