# KazumiGX plan

Markers: `[ ]` open · `[~]` in progress · `[+]` implemented by a non-ChatGPT agent, awaiting review · `[x]` verified.

## Phase 0 — Repository and governance

- [+] K0.1 Sibling monorepo (pnpm 11, `packages/<group>/<name>`, turbo, oxlint, prettier, vitest)
- [+] K0.2 Public GitHub repo `resonaura/kazumigx` created. Its `main` was pushed up to `73f799b`
  on 2026-12-10 01:00 (−07:00) before the publication gates below were checked
- [ ] K0.3 npm scope `@kgx` ownership — **not verified, likely taken**: on 2026-12-10 the
      registry answered 200 for `-/org/kgx/package` (0 public packages; a random name gives 404).
      Confirm the owner's control of `kgx` on npm before any publish; nothing is published
- [~] K0.4 Licensing decision (ADR 0001) — awaiting owner
- [+] K0.5 Architecture gate `scripts/check-architecture.ts`. Ranks every workspace package:
  `packages/*/*`, the engine bindings `@kgx/native` and `@kgx/react` (group `engine`,
  rank 1) and `apps/*`, `examples/*`, `benchmarks/*` (rank 8; nothing may depend on them).
  Dependencies, devDependencies and peerDependencies all count. Size and banned-pattern limits
  also cover `apps/` and the engine's TypeScript; inherited engine debt (11 files over 500
  lines, one 39-file test directory, 3 files with `as unknown as`) is recorded in
  `scripts/architecture-baseline.json` and may only shrink. Seven mutations verified
- [ ] K0.6 CI workflows (TS gate, Rust check, legacy Windows) — reference copy only
- [+] K0.7 Short names: npm scope `@kgx/*`, CLI `kgx`, native binary `kgx-native`, WASM bundle
  `kgx-web`, repository `resonaura/kgx`. The product stays KazumiGX (prose, `KazumiGX*` types,
  internal ids, the updater cache directory). Dated history keeps the old names

## Phase 1 — Extraction (preservation first)

- [+] K1.1 Runtime and bindings extracted to `crates/`; Rust tests repointed to canonical WGSL
- [+] K1.2 Legacy Win95/2K/XP build + PE verifiers → `packages/hosts/legacy`
- [+] K1.3 Legacy packaging takes `--product <json>` and `--repo-root` (`build/product.ts`,
  validated; `products/haus.json` = Haus). `package.ts` + `legacy.nsi` carry no Haus names. With the
  Haus product, output for XP/Win95/Win2K is byte-identical to Haus `package.ts` (zip, README,
  licenses, SHA256SUMS; manifest except `pub_date`). NSIS checked by a preprocessor equivalence
  test, not by `makensis` (not installed). Kept on purpose: toolchain contracts with
  `host-legacy` (target triples `i586-haus-*`, `HAUS_*` linker/sysroot variables, `__hausRequire`,
  `haus-legacy-bundle.js`); renaming them needs a coordinated, VM-verified legacy build
- [+] K1.4 Shaders + transpiler → `@kgx/shaders` (byte-identical constants)
- [+] K1.5 Style IR → `@kgx/ir` (baseline fixture)
- [+] K1.6 Reproducible extractor `tooling/extract` with protect list
- [+] K1.6a Pin extraction to Haus `d77fe0d7` and port its mixed inset/drop shadow tests.

## Phase 2 — Engine capabilities and theme API

- [+] K2.1 Effects registry (namespaced ids, aliases, scoped registries, collisions, fallbacks)
- [+] K2.2 Typed recipes `@kgx/styles`
- [+] K2.3 Component contracts
- [+] K2.4 Theme API: tokens, layers, variants, presets, slots (null/absent), accessibility, cache
- [+] K2.5 Themes: Base, Mizu (Haus-compared), Classic 95/98/2000, Luna, Aero + Aero Dark, Metro, shadcn, HeroUI
- [+] K2.5a Classic colour schemes. Every Classic colour is a palette token (face `surface`,
  bevel `materialRim`/`borderSubtle`/`border`/`materialEdge`, wells `surfaceSecondary`, caption
  `accent`→`accentHover`), so a scheme is a palette. 21 schemes from react95 4.0.0 (MIT, notice in
  `packages/themes/classic`), the set rsnra.art uses: Windows 2000, High Contrast, Brick, Eggplant,
  Rose, Storm and others. Standard keeps its face, caption and desktop colours. Visible changes
  for all variants: `border` is #808080 (was a derived light grey) and text is #000 (was
  near-black); secondary and muted text use the text colour, because the disabled grey fails
  contrast on the face. The 2000 variant's selection and desktop now use #0a246a and #3a6ea5
  (were derived blue and near-white). Pixel test covers Standard and Brick bevels.
- [+] K2.5b Luna from XP.css 0.2.6 and Aero from 7.css 0.21.1 (both MIT; notices in the
  packages; values only, no SVG glyphs or fonts). Luna: button face, border, hover/focus
  rings and pressed face; Blue caption (8 stops) and three-ring frame; 28 px caption for all
  schemes; checkbox, progress, tabs and group-box card. Aero: 7.css button rest/hover/
  pressed/focus/disabled, field borders, 70 % frame hairline and drop shadow, Seven tint
  #4580c4, green progress; light Sky sets `controlFill`/`controlBorderActive`, dark keeps
  deriving. Removed: Aero hover glow (7.css has none) and the reduced-transparency frame
  shadow layer. Pixel tests sample both button faces on the engine
- [+] K2.5c Text shadows, per-side borders and shadow pulses. IR: `TypographyStyle.shadows`,
  `BorderSpec.sides`, `shadowPulse` on styles and states. Engine: `TextStyle.shadows` (offset
  glyph passes, blur through the layer filter), `Style.border_colors`, `Style.shadow_pulse`
  (cosine ease; a pulsing element bumps the active-style epoch so cached subtrees don't freeze
  it). DOM: `text-shadow`, border longhands, one shared `kgx-shadow-pulse` keyframe. Mobile:
  side longhands and the first text shadow only (React Native limit), no pulse. Reduced motion
  holds every pulse still. Used by Luna Blue's caption (side borders, #0f1089 shadow) and Aero
  (7.css field sides, 1 s focus pulse, white caption glow). Captions are theme data only: no
  UI component renders the window `titlebar`/`caption` slots yet. Engine pixel tests cover
  sides, a text shadow and a pulse over time (`test/styles/effects.test.tsx`)
- [+] K2.6 Pixel tests (`packages/renderers/native/test/themes/pixels.test.tsx`, Metal capture on macOS): Classic
  button shows the exact two-ring bevel; Aero dialog shows the 35 % scrim and blurred, blue-tinted
  frame glass. Found and fixed: KGX paints later inset shadows on top while CSS paints the first
  on top, so `renderer-native` now reverses inset shadows (bevel rings were swapped). Recorded: the
  KazumiGX window root holds one child; extra top-level siblings replace each other silently.
  The extractor now picks up the upstream ordering fix from `d77fe0d7`. Linux/Windows
  backends and the legacy software renderer are not covered by this check

## Phase 3 — Renderers and components

- [+] K3.0 Platform services (haptics, touchbar) and host contract `@kgx/host`
- [+] K3.1a Primitives/kit → `@kgx/ui` (Haus layout kept; 32/35 ported cases, 3 left in Haus)
- [+] K3.1b Kit on contracts + theme slots: `design` on `HausUiProvider`; button, card, input,
  checkbox, switch, modal; contract intents mapped per theme; legacy path byte-identical to Haus
- [+] K3.1c Contracts for the remaining kit (slider, progress, select, popover, segmented, tabs,
  menu, sheet, stepper, toolbar, alert, sidebar) via `useSkin`; `input.placeholder` (DOM/RN; KGX
  has no placeholder colour); window contract has no kit component; provider `liquidGlass` reaches
  theme material factories; Base/Classic bind all kit contracts; 165-entry legacy fixture
- [+] K3.2 DOM renderer (135-entry Haus differential fixture)
- [+] K3.3a KazumiGX adapter, now `@kgx/renderer-native` (6 Haus test files ported)
- [+] K3.9 Brand the engine renderer exports `Kgx*` and `KGX_CONTENT_HOST` through extractor
  rewrites. Haus aliases belong to K5.
- [+] K3.3b Engine drag test (Haus lens-drag KazumiGX case, dock part stays in Haus); optional
  `@kgx/renderer-canvas` (`KGX_CANVAS_HOST`) and `@kgx/terminal`; Haus canvas-and-terminal
  test ported (5/5)
- [+] K3.4a `@kgx/platform-materials`: AppKit glass/vibrancy, Windows DWM/acrylic, Linux shell
  blur from Haus `src/platform` (6 Haus test files, 28/28); host types and logger local, YuzuOS id
  configurable, Windows paths take a structural `NativeWindow` instead of Electron
- [+] K3.4b `@kgx/host-electron`: window chrome controller (extracted, app options), failure
  reports (extracted), sender-checked IPC router, navigation guard, menus, text-file picker, preload
  bridge; renderer payloads validated (Haus trusts them). Haus `will-navigate` allows any origin
  that starts with the dev-server origin (`localhost:51730` passes for `:5173`); KGX compares
  origins exactly
- [+] K3.4c `@kgx/platform-desktop`: clipboard, open/save dialogs, native context menus,
  `acquireProcessOwner` (single instance; `lockName`, Haus uses `hub-session.lock`), AppKit quit
  hooks, OS keyring entry (Haus 4 test files 11/11). Not extractable from Haus: tray (not in Haus;
  upstream zed `ebcbb242`), auto-update (kgx-native `updater.rs` + Haus signing), custom
  protocols (Haus camera media only). Still in Haus: `window-controls.ts` (needs `@kgx/ui`
  tokens + KazumiGX, belongs beside `renderer-native`), `appearance.ts`, Hub/HA session storage
- [+] K3.6a KazumiGX browser WASM (`tooling/wasm/build.ts`, `packages/renderers/native/demo`).
  Rust 1.97.1 release link and wasm-bindgen 0.2.127 pass. The single-root React scene visibly
  paints in the Codex in-app browser with WebGL2. WebGPU initializes there but submits invalid
  command buffers and leaves a blank canvas. Custom fonts require registration. No DOM
  accessibility tree, Canvas2D, or software fallback.
- [+] K3.6b `@kgx/charts` (`packages/components/charts`): 20 ported cases pass, including
  native canvas coverage. Home Assistant and server-cache cases stay in Haus. The time-range
  test detected a one-second boundary mutation.
- [+] K3.6c `@kgx/canvas` (`packages/components/canvas`): four portable cases and two
  `renderer-mobile` adapter cases pass. The Expo test detected a duplicate frame submission.
  Three.js is an optional peer. Physical React Native devices and Haus speaker stages were
  outside this verification.
- [+] K3.5 React Native renderer (Haus differential fixture); Reanimated motion not yet verified
- [+] K3.7 `Kgx*` names alongside `Haus*` (110 exports, 7 public entries): `pnpm aliases` generates
  `aliases.ts` / `<entry>-aliases.ts` from the export graph, `--check` and a test keep them in step
  and prove `Kgx* === Haus*` at runtime. Extracted code keeps Haus names (K5 stays a re-export).
  Unchanged on purpose: `--haus-*` CSS variables (rendered output, Haus fixtures) and the Mizu `haus`
  palette. Review whether `HausQrCard`, `HausUpdateCard`, `HausNodeView`, `domain-blueprints`
  belong in the framework
- [+] K3.8 Haptics/Touch Bar identifiers: `configureTouchBar({ namespace, title, inactiveLabel })` (KGX
  defaults; namespace validated, sets `$XDG_RUNTIME_DIR/<namespace>-touchbar-<uid>`; Haus restores
  `haus`/`Haus` in K5, in both the app and the Linux companion). Renamed: ObjC class/selector,
  dispatcher global, item ids `dev.kazumigx.*`, Android `dev.kazumigx.haptics.KgxHapticsModule` /
  Expo `KgxVibration`. Android build not verified (no Android toolchain run)

- [+] K3.10 Use KazumiGX names for engine packages, Rust and NAPI bindings, binary artifacts,
  protocols, environment variables, and local app titles. macOS release addon loads both public
  renderer classes. Attribution lives in README, notices, and source provenance.
- [+] K3.11 Use `@kgx/renderer-mobile` for the React Native adapter and
  `@kgx/renderer-native` for the engine adapter. All 76 workspace test files pass on macOS
  (321 passed, 5 skipped). Physical mobile hardware was outside this verification.
- [+] K3.12 Engine layout under `crates/engine/{runtime,packages}`. Workspace links, the macOS
  release addon, single-threaded browser build, and the extraction manifest use the new paths.
  Windows and Linux engine binaries were outside this verification.

## Phase 4 — Compiler, CLI, tooling

- [+] K4.1a Compiler diagnostics for Tailwind utility lists and HeroUI `@apply`
  (`packages/core/compiler`). Detailed entry points return the same style IR plus ordered
  utility diagnostics. HeroUI diagnostics include the selector and its class-list index.
  Three tests cover the API, including a mutation that misses empty variant styles.
- [+] K4.1b CSS and inline SCSS input through `@kgx/compiler/stylesheet`. Ordered rules
  carry selector lists and portable style IR. Unsupported rules and values produce diagnostics.
  SCSS supports Sass variables and nesting with file imports disabled. Four tests cover both
  formats, source locations and file isolation. A mutation verified the `!important` diagnostic.
- [+] K4.2 `kgx` CLI (`apps/cli`). Compiles CSS/SCSS files or stdin to JSON, with stderr
  diagnostics and strict mode. (The `kazumigx` launcher and its `alias install` were dropped in
  K0.7: the executable itself is now `kgx`.)
- [+] K4.3 Theme Studio (`apps/studio`). Chrome written with `@kgx/ui` primitives in the
  neutral Base theme (follows the system appearance); only the preview takes the selected theme.
  Renderer switch DOM ↔ KazumiGX engine on WASM (WebGL2), lazy-loaded; the engine canvas moves
  into the preview frame. Inspector shows slots and tokens and exports JSON. Nested DOM providers
  no longer overwrite the page's theme variables (only the outermost writes `<html>`). The WASM
  bundle must be rebuilt (`build:web`) to show K2.5c effects; verified in the in-app browser.
- [ ] K4.4 Benchmarks

## Phase 5 — Haus integration (not started; Haus has only local fixes `c5c04229`, `d77fe0d7`, `ee45dc1a`)

- [ ] K5.1 `@haus/ui` re-exports KGX without public API change; Haus checks green
      (Haus keeps its `Gpui*` names as aliases of the `Kgx*` exports; Haus's content host must include `KGX_CANVAS_HOST`; the
      `HomeCategoryDock` drag-hover assertions stay in Haus's lens-drag test)

## Publication gates (all required before pushing source or publishing npm)

- [ ] Owner licensing decision · [ ] provenance/notice review · [ ] secret/confidentiality scan
- [ ] audit report excluded (`kazumigx-pre-extraction-audit.md` is private) · [ ] owner approval to push
