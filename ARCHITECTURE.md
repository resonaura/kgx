# Architecture

KGX separates **capability** (what an engine can draw) from **policy** (what a theme chooses to draw).

## Layers (enforced by `scripts/check-architecture.ts`)

```
log · shaders (0) → ir · engine: native, react (1) → platform/* (1) · effects · styles · contracts ·
  compiler · host (2) → theme (3) → themes/* (4) → renderer-dom · renderer-mobile (5)
  → ui · charts · canvas (6) → renderer-native (6.5) → renderer-canvas (6.6) → terminal (6.7)
  → hosts/* (7) → yuzu/* (7.5) → apps/* · examples/* · benchmarks/* (8)
```

`engine` is `crates/engine/packages/{native,react}`: the NAPI/WASM binding and its React
reconciler. They may depend only on layer-0 packages (`@kgx/log`).

`renderer-native` sits above `ui` because the KGX engine adapter reuses component-level pieces
(`MediaComposition`, `SelectInput`, `Box`).

A package may only depend on packages of a lower or equal rank; dependencies, devDependencies
and peerDependencies all count. Themes may depend on `theme-base` but never on another theme.
Manifests may not contain machine-specific absolute paths. Authored source files stay ≤ 500 lines
and ≤ 25 per directory, in `packages/`, `apps/`, `tooling/`, `scripts/` and the engine's
TypeScript. Debt inherited from upstream engine code is listed in
`scripts/architecture-baseline.json`: a listed file may not grow, and an entry is deleted once it
is no longer needed.

## Packages

- **`@kgx/log`** — unified Haus-style logger (`HH:MM:SS.mmm  LVL  [module]  message`) with
  256-color ANSI badges and per-module colors, credential redaction, error formatting, throttling,
  ring-buffer history, live subscriptions, and global sink configuration (`KGX_LOG_LEVEL`,
  `KGX_LOG_COLOR`, `NO_COLOR`). Zero dependencies; safe in Node, Bun, browser and React Native.
- **`@kgx/shaders`** — canonical `liquid-glass`, `glass-rim`, `progressive-blur` WGSL and the
  continuous-corner GLSL, the WGSL→GLSL transpiler, and the generated constants
  (`pnpm --filter @kgx/shaders compile:check` proves they are current). Wire ids stay
  `haus.*.v1` because the native compositors match on them.
- **`@kgx/ir`** — the UI IR: `UiStyleSpec`, `mergeStyleSpecs`, materials, GlassRim, OKLCH palette
  derivation, motion. Byte-level baseline in `packages/core/ir/test/fixtures/baseline.json`.
- **`@kgx/effects`** — `defineEffect` (namespaced `<ns>.<name>.v<N>` ids, typed params),
  `EffectRegistry` (aliases, app-scoped child registries, `error | keep-first | replace` collision
  policy) and `resolve(id, capabilities)` returning an explicit, portable, or fallback decision with
  a reason. Built-ins keep their `haus.*` ids with `kgx.*` aliases.
- **`@kgx/spaces`** — windows, desktops and screens as pure state: focus, snapping, tiling, full
  screen, overview and saving; the port of a compositor, and a stand-in (`./fake`).
- **`@kgx/icons`** — the light, dark, clear and tinted looks of application icons: a pure engine, and
  `./node` with a C++ worker, a thread and a cache. No user interface; `./canvas` reads SVG with an
  optional peer.
- **`@kgx/styles`** — typed recipes over `UiStyleSpec` (`defineRecipe`, variants, compound
  variants, defaults, per-selection cache). Not a CSS dialect.
- **`@kgx/contracts`** — component contracts: the named slots a theme may fill
  (button, card, input, checkbox, switch, dialog, window).
- **Names.** Public API exports canonical `Kgx*` names (`KgxUiProvider`, `useKgxUi`,
  `createKgxUiTheme`, `KGX_*`). Legacy `Haus*` alias twins were removed in K5.3; `pnpm aliases`
  checks that no `Haus*` exports return.
- **`@kgx/theme`** — the open theme API (see `docs/architecture/themes.md`).
- **`@kgx/compiler`** — Tailwind and HeroUI source compilers producing IR.
  `compileClassListWithDiagnostics` reports utilities that emit no style with their token index.
  `compileComponentCssWithDiagnostics` reports the same for parsed HeroUI `@apply` rules,
  with indices scoped to each selector's class list.
  The build-time entry `@kgx/compiler/stylesheet` compiles CSS or inline SCSS into ordered
  `{ selectors, style }` rules. [PostCSS](https://postcss.org/api/) ·
  [Dart Sass](https://sass-lang.com/documentation/js-api/functions/compilestring/)
  It handles portable dimensions, display, flex direction, gap, margin and padding shorthands,
  pixel font size and radius, literal hex and RGB colors, opacity, and `@apply`. Callers select
  rules and handle cascade across selectors. At-rules other than `@apply`, nested CSS rules,
  `!important`, and unrecognized values produce diagnostics. Sass expands variables and
  nesting without loading other stylesheets. Declaration locations in SCSS output refer to
  expanded CSS, and Sass warnings and errors refer to the input.
- **`@kgx/glass`** — native views for iOS and Android that Expo does not have: glass that bends,
  blur that grows, lists that fade. `@kgx/renderer-mobile/glass` draws KGX with them.
- **`@kgx/haptics`, `@kgx/touchbar`** — platform services from Haus. App-visible Touch Bar
  names come from `configureTouchBar`; native class and module names are KGX-named.
- **`@kgx/watch`** — the kit on a wrist: the same few controls in SwiftUI for watchOS and in
  Compose for Wear OS, and the tokens of a theme written into Swift and Kotlin.
- **`@kgx/platform-materials`** — native window materials for any desktop host: AppKit
  Liquid Glass/vibrancy (`koffi`), Windows 11 DWM / Windows 10 acrylic, Linux Blur My Shell, KWin,
  Hyprland and YuzuOS. Depends on no host or Electron: Windows paths take a `NativeWindow`
  (`BrowserWindow` satisfies it); diagnostics go through `configurePlatformLogger`.
- **`@kgx/platform-desktop`** — desktop OS services for KazumiGX or Electron-main hosts:
  clipboard, dialogs, context menus, single-instance ownership, AppKit quit hooks, OS keyring.
- **`@kgx/yuzu-host`** — what a program of YuzuOS gets from outside (ADR 0011): files, settings,
  messages and other programs, over a virtual disk in memory or on a page, with one suite for all adapters.
  `/node` has the socket between the shell and its programs.
- **`@kgx/yuzu-files`** — the files, disks, tags and openers of a system as the file system of the
  file manager: the page and the computer use the same one.
- **`@kgx/yuzu-data`** — what the programs keep: SQLite with migrations, in a thread beside the window.
- **`@kgx/yuzu-monitor`** — what a Linux system does, for the Activity Monitor, read in a thread beside the window
  (`docs/architecture/monitor.md`).
- **`@kgx/yuzu-search`** — the search of the desktop: ranking by match and habit, instant answers and providers;
  no React (`docs/architecture/search.md`).
- **`@kgx/yuzu-registry`** — all programs of a computer in one list: bundles with `Yuzu.toml`, AppImages, desktop entries,
  Flatpak; installing, removing, and which of them the person has allowed.
- **`@kgx/host-electron`** — Electron as a platform host around the DOM renderer: window
  chrome and materials, sender-checked IPC, navigation guard, native menus and file picker, crash
  recovery reports. Entries: main (`.`), `/preload`, process-neutral `/shared`.
- **`@kgx/app`** — one app source for every engine (ADR 0007): the `AppHost` port (window,
  clipboard, notifications, dialogs, secure storage, appearance; each with `support`, unsupported
  calls throw `UnsupportedError`), adapters (`/native` so far), the `/testing` conformance suite,
  platform files (`tray.macos.ts`) resolved by `/bun`, `/vite` and `/metro`, `kgx-<os>` export
  conditions, `platform.os`/`engine`/`has()`, and `/check` behind `kgx check`.
- **`@kgx/host`** — the host-adapter contract every renderer implements (`UiHostAdapter`,
  `UiContentHost`, media/scroll/typography helpers). Apps add leaves by augmenting
  `UiHostExtensions`; composed video takes an injected `HostMediaComposer`.
- **`@kgx/renderer-dom`** — React DOM host, glass rim, liquid glass, popovers, motion
  (`./helpers` exposes box-prop builders for tests and adapters).
- **`@kgx/renderer-mobile`** — React Native host and IR compilers; `./compilers` never loads
  `react-native`.
- **`@kgx/ui`** — primitives, kit, styles, tokens, generated recipes. Without a `design`
  it draws the Haus/Mizu skin unchanged; with one, every kit component draws its
  contract's slots from the theme (`src/design`, see `docs/architecture/themes.md`). Apps add context via `UiContextExtensions`.
  `./web` holds DOM-only components that measure, focus or animate real elements (`PopupMenu`,
  `PresenceGrid`, `VirtualSections`, `SmoothImage`); the root entry never imports it.
- **`@kgx/charts`** — renderer-neutral chart scenes, Canvas 2D and SVG painters, sparklines,
  and chart cards. The data contracts are structural and can be supplied by the application.
- **`@kgx/shell`** — the parts of a desktop shell: dock, menu bar with its panels, Launchpad,
  switcher, notifications, level displays and window frames. Data and callbacks in, no services:
  a shell connects them (`apps/yuzuos`). Icons come from the pack of the `KgxUiProvider`.
- **`@kgx/desktop`** — the shell of YuzuOS over ports for windows and services, with mocks of them
  (`./mocks`) that let it run in a page, and the programs of the shell (`./programs`), which
  `apps/yuzuos` runs as separate processes. See `docs/architecture/desktop.md`.
- **`@kgx/compositor`** — the windows of other programs for a shell (ADR 0010): their state,
  commands and `<ClientWindow>`, by the port of `@kgx/spaces`.
- **`@kgx/canvas`** — host-backed Canvas, ThreeCanvas, and OrbitRig. Load the optional
  `three` peer when using the Three.js integration. React Native canvas adapters live in
  `@kgx/renderer-mobile`.
- **`@kgx/renderer-native`** — the KGX engine renderer: `KGX_CONTENT_HOST` over `@kgx/react`
  over the KGX runtime. The extractor maps Haus adapter names to the KGX API.
  Without the canvas add-on, a canvas keeps its layout box empty and warns once. Haus-only leaves
  (camera filmstrip, brand icons) stay in Haus and are added by spreading the host. Building `@kgx/react` needs only its TS layer (`pnpm engine:js`); running
  its tests needs the native NAPI binding.
- **`@kgx/renderer-canvas`** — optional canvas for the KGX engine: Skia 2D (`@napi-rs/canvas`) and
  WebGL2 over native OpenGL (`koffi`), plus a GLSL ES → Core transpiler. Compose it with
  `{ ...KGX_CONTENT_HOST, ...KGX_CANVAS_HOST }`. `renderer-native` keeps `@napi-rs/canvas` only as an
  optional peer for image sampling.
- **`@kgx/console`** — a terminal of KGX elements over `@xterm/headless`: state, keys, mouse, view. It
  needs no canvas, so it runs wherever KGX draws.
- **`@kgx/terminal`** — optional `@xterm/headless` terminal (`KgxXtermTerminal`, engine,
  keymap, search, palette) painted on a `renderer-canvas` surface. `./theme` is the palette
  alone, with no imports, for browser bundles that must not load the native canvas.

## Native engine

`crates/engine/runtime` holds the Rust runtime. `crates/engine/packages` holds its bindings and host
crates. Source revisions are recorded in `UPSTREAM.json`. The native compositor and the legacy D3D9/soft
renderers implement the shaders above; the Rust tests in `kgx_soft` and `kgx_windows_legacy` read the canonical
WGSL from `packages/graphics/shaders` so drift is caught by `cargo test`.
The compositor, Liquid Glass shader, native motion engine and incremental rendering are described
in `docs/architecture/compositor.md`. Machines without a GPU, the CPU rasterizer `kgx_soft` and the levels
of effects are described in `docs/architecture/software.md`.

### KazumiGX in the browser

Install the `wasm32-unknown-unknown` rustup target for Rust 1.97.1 and put
`wasm-bindgen-cli` matching the pin in `crates/engine/packages/native/Cargo.toml` on PATH.
Run `pnpm --filter @kgx/native build:web` and `pnpm engine:js`, then start
`pnpm exec vite --host 127.0.0.1` from the workspace root. Open
`/packages/renderers/native/demo/` on the port printed by Vite.

The build emits single-threaded browser bindings under
`crates/engine/packages/native/wasm/`. Set `CARGO_TARGET_DIR` to reuse a build cache and
`WASM_BINDGEN` to select the CLI executable. The browser renderer uses the same
`applyBatch` protocol as the desktop renderer and appends its own canvas.
The demo requests WebGL2. Use `?backend=auto` to exercise WebGPU preference and
initialization fallback, or `?backend=webgpu` to require WebGPU.

KazumiGX renders to the canvas without a DOM accessibility tree. The web platform
registers its bundled fonts. Other fonts must be registered with KGX to render
in the canvas. There is no Canvas2D or software backend.
