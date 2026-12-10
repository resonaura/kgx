# Architecture

KGX separates **capability** (what an engine can draw) from **policy** (what a theme chooses to draw).

## Layers (enforced by `scripts/check-architecture.ts`)

```
shaders (0) → ir (1) → effects · styles · contracts (2) → theme (3) → themes/* (4) → renderers (5) → hosts (6)
```

A package may only depend on packages of a lower or equal rank. Themes may depend on `theme-base`
but never on another theme. Manifests may not contain machine-specific absolute paths. Authored
source files stay ≤ 500 lines and ≤ 25 per directory.

## Packages

- **`@kazumigx/shaders`** — canonical `liquid-glass`, `glass-rim`, `progressive-blur` WGSL and the
  continuous-corner GLSL, the WGSL→GLSL transpiler, and the generated constants
  (`pnpm --filter @kazumigx/shaders compile:check` proves they are current). Wire ids stay
  `haus.*.v1` because the native compositors match on them.
- **`@kazumigx/ir`** — the Haus UI IR, extracted unchanged: `UiStyleSpec`, `mergeStyleSpecs`,
  materials, GlassRim, OKLCH palette derivation, motion. Byte-level baseline in
  `packages/core/ir/test/fixtures/haus-baseline.json`.
- **`@kazumigx/effects`** — `defineEffect` (namespaced `<ns>.<name>.v<N>` ids, typed params),
  `EffectRegistry` (aliases, app-scoped child registries, `error | keep-first | replace` collision
  policy) and `resolve(id, capabilities)` returning an explicit, portable, or fallback decision with
  a reason. Built-ins keep their `haus.*` ids with `kgx.*` aliases.
- **`@kazumigx/styles`** — typed recipes over `UiStyleSpec` (`defineRecipe`, variants, compound
  variants, defaults, per-selection cache). Not a CSS dialect.
- **`@kazumigx/contracts`** — component contracts: the named slots a theme may fill
  (button, card, input, checkbox, switch, dialog, window).
- **`@kazumigx/theme`** — the open theme API (see `docs/architecture/themes.md`).

## Native engine

`crates/gpui` and `crates/gpuix` are the Haus forks, copied verbatim from the pinned commit (see
`PRESERVATION.md`, `UPSTREAM.json`). The GPUIX native compositor and the legacy D3D9/soft
renderers implement the shaders above; the Rust tests in `gpui_windows_legacy` read the canonical
WGSL from `packages/graphics/shaders` so drift is caught by `cargo test`.
