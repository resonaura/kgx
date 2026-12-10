# Architecture

KGX separates **capability** (what an engine can draw) from **policy** (what a theme chooses to draw).

## Layers (enforced by `scripts/check-architecture.ts`)

```
shaders (0) → ir (1) → platform/* (1) · effects · styles · contracts · compiler · host (2)
  → theme (3) → themes/* (4) → renderer-dom · renderer-native (5) → ui (6)
  → renderer-kgx (6.5) → canvas-kgx (6.6) → terminal (6.7) → hosts/* (7)
```

`renderer-kgx` sits above `ui` because the KGX engine adapter reuses component-level pieces
(`MediaComposition`, `SelectInput`, `Box`).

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
- **Names.** Public API has `Kgx*` names (`KgxUiProvider`, `useKgxUi`, `createKgxUiTheme`, `KGX_*`)
  bound to the same values as the extracted `Haus*` names; both stay exported. Alias modules are
  generated (`pnpm aliases`); never edit them by hand.
- **`@kazumigx/theme`** — the open theme API (see `docs/architecture/themes.md`).
- **`@kazumigx/compiler`** — Tailwind and HeroUI source compilers producing IR (no runtime CSS).
- **`@kazumigx/haptics`, `@kazumigx/touchbar`** — platform services from Haus. App-visible Touch Bar
  names come from `configureTouchBar`; native class and module names are KGX-named.
- **`@kazumigx/platform-materials`** — native window materials for any desktop host: AppKit
  Liquid Glass/vibrancy (`koffi`), Windows 11 DWM / Windows 10 acrylic, Linux Blur My Shell, KWin,
  Hyprland and YuzuOS. Depends on no host or Electron: Windows paths take a `NativeWindow`
  (`BrowserWindow` satisfies it); diagnostics go through `configurePlatformLogger`.
- **`@kazumigx/platform-desktop`** — desktop OS services for GPUIX or Electron-main hosts:
  clipboard, dialogs, context menus, single-instance ownership, AppKit quit hooks, OS keyring.
- **`@kazumigx/host-electron`** — Electron as a platform host around the DOM renderer: window
  chrome and materials, sender-checked IPC, navigation guard, native menus and file picker, crash
  recovery reports. Entries: main (`.`), `/preload`, process-neutral `/shared`.
- **`@kazumigx/host`** — the host-adapter contract every renderer implements (`UiHostAdapter`,
  `UiContentHost`, media/scroll/typography helpers). Apps add leaves by augmenting
  `UiHostExtensions`; composed video takes an injected `HostMediaComposer`.
- **`@kazumigx/renderer-dom`** — React DOM host, glass rim, liquid glass, popovers, motion
  (`./helpers` exposes box-prop builders for tests and adapters).
- **`@kazumigx/renderer-native`** — React Native host and IR compilers; `./compilers` never loads
  `react-native`.
- **`@kazumigx/ui`** — primitives, kit, styles, tokens, generated recipes. Without a `design`
  it draws the Haus/Mizu skin unchanged; with one, every kit component draws its
  contract's slots from the theme (`src/design`, see `docs/architecture/themes.md`). Apps add context via `UiContextExtensions`.
- **`@kazumigx/renderer-kgx`** — the KGX engine renderer: `KGX_CONTENT_HOST` over `@gpuix/react`
  (our GPUI/GPUIX fork; the Rust crates keep their upstream names). Haus's
  `Gpui*`/`GPUIX_CONTENT_HOST` names become `Kgx*`/`KGX_CONTENT_HOST` through extractor rewrites.
  Without the canvas add-on, a canvas keeps its layout box empty and warns once. Haus-only leaves
  (camera filmstrip, brand icons) stay in Haus and are added by spreading the host. Building `@gpuix/react` needs only its TS layer (`pnpm gpuix:js`); running
  its tests needs the native NAPI binding.
- **`@kazumigx/canvas-kgx`** — optional canvas for the KGX engine: Skia 2D (`@napi-rs/canvas`) and
  WebGL2 over native OpenGL (`koffi`), plus a GLSL ES → Core transpiler. Compose it with
  `{ ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST }`. `renderer-kgx` keeps `@napi-rs/canvas` only as an
  optional peer for image sampling.
- **`@kazumigx/terminal`** — optional `@xterm/headless` terminal (`KgxXtermTerminal`, engine,
  keymap, search, palette) painted on a `canvas-kgx` surface.

## Native engine

`crates/gpui` and `crates/gpuix` are the Haus forks, copied verbatim from the pinned commit (see
`PRESERVATION.md`, `UPSTREAM.json`). The GPUIX native compositor and the legacy D3D9/soft
renderers implement the shaders above; the Rust tests in `gpui_windows_legacy` read the canonical
WGSL from `packages/graphics/shaders` so drift is caught by `cargo test`.
