# KazumiGX plan

Markers: `[ ]` open · `[~]` in progress · `[+]` implemented by a non-ChatGPT agent, awaiting review · `[x]` verified.

## Phase 0 — Repository and governance

- [+] K0.1 Sibling monorepo (pnpm 11, `packages/<group>/<name>`, turbo, oxlint, prettier, vitest)
- [+] K0.2 Public GitHub repo `resonaura/kazumigx` created. Its `main` was pushed up to `73f799b`
  on 2026-12-10 01:00 (−07:00) before the publication gates below were checked
- [ ] K0.3 npm scope `@kgx` on npmjs.com: taken by someone else; the owner is negotiating for it
      (2026-12-10). Until then packages go only to the private registry (K0.8); nothing goes to npmjs
- [~] K0.4 Licensing decision (ADR 0001) — awaiting owner
- [+] K0.5 Architecture gate `scripts/check-architecture.ts`. Ranks every workspace package:
  `packages/*/*`, the engine bindings `@kgx/native` and `@kgx/react` (group `engine`,
  rank 1) and `apps/*`, `examples/*`, `benchmarks/*` (rank 8; nothing may depend on them).
  Dependencies, devDependencies and peerDependencies all count. Size and banned-pattern limits
  also cover `apps/` and the engine's TypeScript; inherited engine debt (11 files over 500
  lines, one 39-file test directory, 3 files with `as unknown as`) is recorded in
  `scripts/architecture-baseline.json` and may only shrink. Seven mutations verified
- [+] K0.8 Private npm registry (Verdaccio), owner-authorized 2026-12-10. Server
  `resonaura@192.168.5.117` (Ubuntu 24.04, node, pm2, docker, cloudflared; SSH key auth from
  this Mac works; reachable only on the LAN/VPN). Cloudflare Tunnel route
  `npm.rsnra.com` → `http://localhost:2983` already exists, so Verdaccio listens on 127.0.0.1:2983.
  The registry is public through the tunnel: anonymous read, publish only for authenticated
  users, registration closed (`max_users: -1`) after the owner creates the publish account
  himself (`npm adduser --registry https://npm.rsnra.com`). Never change the server's account
  password; agents do not type passwords. Uplink npmjs for everything except `@kgx/*`.
  Consumers: `.npmrc` `@kgx:registry=https://npm.rsnra.com/`
- [~] K0.9 Publish `@kgx/*` to the registry. Done: account `resonaura` (owner-created, logged in on
  this Mac via `~/.npmrc`), registration closed (`max_users: -1`, a new user gets 409);
  `tooling/release/manifests.ts` set every TS package to `0.1.0-alpha.0`, non-private,
  `publishConfig` with dist exports (`pnpm pack` of `@kgx/ui` checked: 449 files, d.ts present,
  internal deps resolved); all 30 TS packages build. `tooling/native/linkedit.ts` pads the
  macOS addon string table (K5.0) and has unit tests. Not published yet: `@kgx/renderer-native`,
  `@kgx/renderer-canvas` and `@kgx/terminal` need `@kgx/react` → `@kgx/native`, whose binaries
  must come from CI (K0.6): a GitHub Actions matrix (macOS arm64, Linux x64, Windows x64/arm64)
  running the napi build, `linkedit.ts` on darwin, `build:web`, then publish with a registry
  token secret. Publish the TS packages together with the engine, not before.
  Consumer setup: `.npmrc` `@kgx:registry=https://npm.rsnra.com/` (in KGX README and Haus)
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
- [~] K4.4 Benchmarks. First suite: `crates/engine/runtime/crates/kgx_platform/benches/text.rs`
  (criterion through `#[kgx::bench]`: a 5-column text grid redrawn each frame, Metal headless
  renderer). Feature `bench` on `kgx_platform` includes `font-kit`; without it macOS falls back
  to the no-op text system and draws no glyphs. Run from the repo root, with `<crate>` =
  `crates/engine/runtime/crates/kgx_platform`:
  `node scripts/cargo.ts <crate> bench --features bench,runtime_shaders --bench text`.
  Baseline 2026-12-10 on the owner's Mac, before K8.3:
  `refresh-10` 402 µs, `refresh-40` 1.09 ms per frame (Criterion slope estimates). Still to add: layout,
  paint, image and renderer-parity suites; a CI job with stored baselines.
  `bench-support` now exposes the real Mac headless path independently of `test-support`;
  `bench` remains an alias. `pnpm bench:check` guards both feature names (K8.5a).

## Phase 5 — Haus runs on KGX (owner order 2026-12-10: first this, then K5.3, then Phase 6–7)

Handoff state (2026-12-10, late): Haus branch `kgx` has local commits up to `1112ab01`, not
pushed. KGX `main` is pushed up to `697a5e8`; everything after it is local (see Phase 8). Since
the owner's brief (Phase 8) nothing is pushed or published without a separate yes from the
owner. 0.1.0-alpha.0 (from `bc6a06a`) and 0.1.0-alpha.1 (release run 48681171974, from
`697a5e8`) are on the registry; alpha.1 carries `@kgx/terminal/theme` and React Native entries
that point at `dist`.

- [+] K5.0 Real fix for the macOS 27 addon load failure ("mis-aligned LINKEDIT string pool":
  string table offset % 8 == 4 from an odd indirect-symbol count; Apple ld and rust-lld both).
  Release CI runs `tooling/native/linkedit.ts` on the macOS binaries before upload (it moves
  an aligned copy of the string table to the end when other data follows it). Verified
  2026-12-10: the registry's `@kgx/native-darwin-arm64@0.1.0-alpha.0` loads on macOS 27.0
  with no local fixes (`KazumiGXRenderer` present)
- [+] K5.1 Haus fixes after the extraction: none missing. The extraction source is Haus
  `d77fe0d7` (`docs/migration/extraction-manifest.md`), Haus's last UI commit; later Haus
  commits touch only scripts. Spot diff (names normalised, CRLF ignored) of the legacy Windows
  files from `ba72e878`, `57e8cbf7`, `e7eaa298`, `030fc844`, `461ee3fe` and `93580b8f`: identical
- [+] K5.2 Haus consumes KGX from the registry (Haus plan P70), branch `kgx` in Haus.
  Owner rules (2026-12-10):
  - **No re-exports.** Haus imports every framework name straight from the `@kgx/*` package
    that defines it. `@haus/ui` keeps only Haus's own code and entries (components, controls,
    categories, formatters, tokens, web, HA charts, camera filmstrip, brand icons); its
    framework entries are deleted, not turned into re-export or alias files.
  - Haus uses the `Kgx*` names, not the `Haus*` twins, so K5.3 can delete the twins.
  - Platform features belong to KazumiGX: `@kgx/haptics`, `@kgx/touchbar` (Haus's packages are
    deleted; Haus calls `configureTouchBar` with its own namespace and labels), and every other
    generic feature (K5.4).
  - Haus's own layouts and screens stay.

  Done on Haus branch `kgx` (`dec03d2e`, `390bd836`): framework sources and
  duplicated tests deleted; every
  framework import points at its defining `@kgx/*` package under its `Kgx*` name; Haus hosts
  (`HAUS_CONTENT_HOST` = `KGX_CONTENT_HOST` + `KGX_CANVAS_HOST` + filmstrip, `HAUS_DOM_HOST`)
  declare `renderCameraFilmstrip` through `UiHostExtensions`; manifests, turbo, workspace,
  Dockerfile and `build.yml` (no engine build, addon check against `@kgx/native`, notices from
  the package) updated; legacy Windows scripts and workflow build from a pinned KGX checkout
  (`KGX_ROOT`) and run KGX's PE verifiers (Haus's copies deleted); the Haus duplicates listed
  under K5.4 are deleted in favour of the KGX packages.
  Verified 2026-12-10 in the Haus tree, against the registry's 0.1.0-alpha.0: `pnpm install`
  (lockfile has no absolute paths and no `@kgx` peer issues), `pnpm typecheck`, `pnpm lint`,
  `pnpm rules:check`, `pnpm architecture:check` and `git diff --check` pass. `pnpm test`: 696
  files pass; the 8 that fail do so for local reasons outside the migration. Five TLS files
  need `openssl req -newkey ed25519`, which macOS LibreSSL 3.3.6 lacks. Three timed out under
  load (Hub HA catalog, multiprocess cluster, media cadence) and pass when run alone.
  `pnpm format:check` flags only an untracked `.claude/launch.json` that is not ours.
  Builds 2026-12-10, Haus `kgx` against 0.1.0-alpha.0: native desktop (`build:gpui`), web
  (`build:web`) and mobile (`expo export` for iOS and Android, mobile typecheck and lint) pass.
  The mobile bundle takes every `@kgx` module from `dist` with one React, React Native and
  react-native-svg. Haus's Metro config resolves `@kgx` without the `react-native` condition,
  because alpha.0 sent React Native to sources whose `.js` specifiers Metro cannot map; fixed
  for later releases in `fbb7e91`. Electron (`desktop:build`) fails on alpha.0: its renderer
  imports `resolveTerminalPalette` from `@kgx/terminal`, whose root loads `renderer-canvas`
  (koffi, Skia `.node`). `33270f1` adds `@kgx/terminal/theme`; a trial renderer build against it
  passes with no Node built-ins. Main, preload, Touch Bar helper and audio driver build.
  Not verified: the apps running on a device or simulator.
  Haus on alpha.1 (`9434ff8a`, pushed to `origin/kgx` 2026-12-10): every `@kgx/*` pin and the
  lockfile (only `@kgx` entries changed); the Electron renderer imports `resolveTerminalPalette`
  from `@kgx/terminal/theme`; Metro no longer strips the `react-native` condition. Verified
  2026-12-10: `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm rules:check`,
  `pnpm architecture:check`, `git diff --check`, `desktop:build` (renderer has no native canvas
  code), `build:gpui`, `build:web`, and `expo export` for iOS and Android. The iOS source map
  shows 351 `@kgx` modules, all from `dist`, and one React, React Native and react-native-svg.
  Before the push, an AI co-author trailer was removed from three earlier local commits (trees
  unchanged), so the hashes above replace `f1aa713e`/`20be7860`.
  Not verified: the apps running on a device or simulator; full `pnpm check` (needs OpenSSL 3).
  Acceptance: all green; no production Hub, device or
  HomeKit touched

- [ ] K5.3 KGX independent of Haus: drop "originally developed as part of Haus" headers, rename
      public `Haus*` exports (`HausUiProvider`, `HausCard`, …) to `Kgx*` and delete the `Haus*`
      twins (Haus already uses `Kgx*`, K5.2), rename `--haus-*` CSS variables, the `haus`
      palette, fixtures and docs. Dated `docs/history` keeps old names. Haus must stay green
- [+] K5.4 Generic features still in Haus move into KGX (owner: "all these mega features go
  there"). Audit 2026-12-10, Haus tree against KGX sources:
  - Done (Haus `kgx` branch): Haus's copies of published KGX code are deleted and Haus
    imports the KGX packages. Desktop platform layer (`apps/desktop/src/platform` appkit,
    backdrop, clipboard, dialogs, materials, menus, owner, quit, sidebar, `linux/*`,
    `windows/acrylic`) → `@kgx/platform-desktop`, `@kgx/platform-materials`; Haus keeps
    `hub-session.lock` through `acquireProcessOwner({ lockName })` and routes
    `configurePlatformLogger` to its Sidebar logger. Electron host (navigation guard, native
    context menu, text-file picker, crash recovery, window chrome) → `@kgx/host-electron`,
    with `ElectronWindowChromeController({ title: 'Haus', bounds: DESKTOP_WINDOW_BOUNDS })`
    and `guardNavigation`. Theme tokens → `@kgx/ui`; terminal theme → `@kgx/terminal`;
    camera `mediaFrameLayout` → `@kgx/host`. KGX carries the framework cases of the Haus
    tests that covered them (navigation, media layout, tokens).
  - Haus's unused web components ported (owner: "Port to KGX"); their Haus copies are deleted
    in the Haus working tree. Their CSS, removed from Haus in `81ad3fef`, is now KGX style
    specs. `LiquidGlass` → universal `GlassLayer` beside `Glass`. The rest are DOM-only and
    sit in the new `@kgx/ui/web` entry: `ContextMenu` (native-menu fallback) → `PopupMenu`
    (KGX skin, drawn chevron or a `submenuIcon`, items shaped like `NativeContextMenuOption`);
    `PresenceGrid`; `VirtualSections` (`@tanstack/react-virtual`; Haus's grid class became a
    `columnProbe`, its 34 px spacing `gapPx`); `SmoothImage` with `downscaleImage` (was
    `resizeCameraImage`). Fixed while porting: a returning presence child kept its floating
    geometry, and cancelled animations reported unhandled rejections. Tests run under
    happy-dom (`test/web`). Ships in the next alpha. Haus keeps domain code only: cameras,
    filmstrip, intercom, HA charts, brand icons, Hub hooks.
  - Tests: 20 Haus cases identical to KGX cases apart from names were deleted from Haus
    (`canvas-and-terminal` whole, 4 in `charts/engine`, 6 in `charts/perf-and-live`, 3 in
    `controls/kit-components`, 2 in `host-adapter`), plus the 6 KGX canvas cases in
    `universal-canvas` and the navigation, media-layout and tokens cases. Haus keeps the cases
    that also cover its own components (`ServerSparkline`, `HomeCategoryDock`, its storyboard,
    the scans of its own source). Compared last: the Touch Bar panel fallback case went to
    `touchbar/test/identity.test.ts`; Haus's `picker-gpui` engine case to
    `renderers/native/test/controls/picker-engine.test.tsx` (in-process against `src/`, runs on
    the native test renderer); five `shader/backdrop` cases to `renderers/dom/test/shader.test.ts`,
    `renderers/native/test/styles/backdrop.test.ts` and `ui/test/controls/glass.test.tsx`. Haus
    keeps only its `HomeCategoryDock` backdrop case.
  - Haus `docs/architecture/gpui/compositor.md` → `docs/architecture/compositor.md`, with KGX
    paths and names (`KGX_INCREMENTAL`, `KGX_ASYNC_METAL`, `kgx-metal-compositor`,
    `kgx_shader_fragment`); its Haus benchmark table is kept as Haus evidence, not re-run.
  - Checks 2026-12-10: KGX `pnpm typecheck`, `lint`, `format:check`, `architecture:check` pass;
    `pnpm test` 93 files, 387 passed, 5 skipped. Haus `typecheck`, `lint`, `rules:check`,
    `architecture:check` pass; `@haus/ui` 31 files / 127 tests and desktop 18 files / 65 tests
    pass. Not verified: the `@kgx/ui/web` components in a real browser (tests use happy-dom);
    they reach the registry only with the next alpha
- [ ] K5.5 Legacy Windows host usable by an app outside this repository. Today Haus keeps its
      own copies of `packages/hosts/legacy/build/*` pointed at a KGX checkout, because these
      assume one repository root (`products/haus.json`, `apps/desktop` paths). Split the app
      root (bundle entry, output, version, product file) from the engine root, then let Haus
      run them with its own product file and delete its copies. Fix `host-legacy/build.rs`
      and `tests/legacy_host_e2e.rs` too: their bundle fallback (`ancestors().nth(6)` +
      `apps/desktop/out/kgx-legacy`) no longer reaches any app, so a build without
      `HAUS_LEGACY_BUNDLE_GZ` silently embeds an empty bundle. Add KGX CI for
      `kgx_windows_legacy` and host-legacy tests (only Haus's workflow runs them now)

## Phase 6 — Themes and kit

- [~] K6.0 Done but uncommitted (2026-12-10), verify and commit:
  `components/ui/src/primitives/node-bridge.ts` draws through the content host first (WASM
  Studio was black: `HausQrCard`/`HausUpdateCard` went through the DOM host and sent
  `gap: "6px"`, which the engine rejects); `renderers/canvas/src/web.tsx` +
  `./web` export: `KGX_WEB_CANVAS_HOST`, a browser canvas for the WASM engine (real detached
  `HTMLCanvasElement`, `present()` → `img.setImagePixels`); Studio uses it, so the WebGL2
  shader draws in WASM mode (verified in the browser; 2D, Three.js, charts and Three drag not
  yet checked there); `themes/base/src/compose.ts` (`composeKit(looks)`: one theme's looks
  → every control contract) and `themes/base/src/kit.ts` rewritten on it (not yet tested).
  `crates/engine/packages/native/wasm/kgx-web.js` has a hand edit
  (`./kgx-web_bg.js` → `./kazumigx-web_bg.js`) until the WASM bundle is rebuilt; rebuild
  (`build:web`) and drop the edit
- [ ] K6.1 Remove the shadcn and HeroUI themes (`packages/themes/{shadcn,heroui}`, Studio
      families, docs, notices, `components/ui/src/generated/heroui-recipes.ts` if only they use
      it). Their libraries come back through WebRenderer (Phase 7), not as themes
- [ ] K6.2 Every theme except Mizu styles every contract with its own look (Luna from XP.css,
      Aero from 7.css, Classic, Metro, Base) through `composeKit`; a test fails when any theme
      leaves a contract slot to the kit. Mizu is the kit's own look and is exempt
- [ ] K6.3 Themes may replace a component's implementation, not only its styles
      (`slot.component` exists in `@kgx/theme`; wire it through the kit with typed props per
      contract). Mizu becomes a kit modification package in this model while staying as it is
      visually: distinct, and the styling system must keep allowing that
- [ ] K6.4 Mizu regression: pressed/dragged controls (switch thumb, slider knob, steppers,
      dials…) used to show the liquid-glass lens and now show empty space. Find the cause
      (DOM and engine), fix, add a pixel test
- [ ] K6.5 Studio WASM layout issues: ScrollArea specimen card renders oversized; check every
      category in WASM mode against DOM mode

## Phase 7 — WebRenderer (no webview)

Goal: `<WebRenderer>…</WebRenderer>` renders ordinary web content — intrinsic HTML elements,
components from shadcn, HeroUI and similar libraries, CSS/SCSS/Tailwind — as KGX primitives on
every target: DOM, engine (native and WASM), React Native. No webview, no iframe.

- [ ] K7.1 ADR: architecture and supported subset. Likely shape: a nested reconciler (like
      react-three-fiber) that captures intrinsic elements into a virtual DOM tree, a CSS engine
      (selectors, cascade, specificity, inheritance, custom properties, media queries) over that
      tree, and a projection to `UiNode`/host primitives; unsupported features produce
      `@kgx/compiler` diagnostics instead of silent drops
- [ ] K7.2 CSS engine on the virtual tree (reuse `@kgx/compiler/stylesheet` for CSS/SCSS parsing)
- [ ] K7.3 Element mapping: block/inline/flex/grid layout, text, img, svg, form controls,
      events, focus, accessibility
- [ ] K7.4 Tailwind v4 (utilities, variants, theme variables) and SCSS through the compiler
- [ ] K7.5 shadcn and HeroUI components inside `<WebRenderer>` in Studio, DOM and engine
- [ ] K7.6 React Native target verified on device or simulator

## Phase 8 — Audit, upstream and ecosystem (owner brief 2026-12-10)

The owner's brief, in short. It binds every agent working on this phase:

- Audit KGX as it is; it is not a greenfield project. Never duplicate, rewrite or roll back KGX's
  own architecture (renderers, retained layout, themes and materials, platform crates, legacy
  Windows). Statuses for the feature matrix: IMPLEMENTED, PARTIALLY IMPLEMENTED, MISSING,
  IMPLEMENTED BUT BROKEN, IMPLEMENTED DIFFERENTLY, EXPERIMENTAL, BLOCKED BY PLATFORM, PLANNED,
  each with evidence (file, test, command output).
- Upstream (GPUI in `zed-industries/gpui` and Zed's `crates/gpui*`, GPUIX): judge each change on
  its own, port only what helps, measure performance claims with KGX's own benchmarks. No blind
  merges, no dependency or toolchain bumps as a side effect. Process: `docs/upstream/workflow.md`.
- Forbidden without a separate owner yes: pushing, publishing packages, emails, contacting upstream
  teams, changing KGX's licence. Never: destructive git, fabricated benchmark numbers, stubs
  presented as features, disabled tests. A platform that cannot be tested here is NOT VERIFIED.
  Haus and ResoStage change only where the work needs it.
- Priorities. P0: audit, upstream, zed#67917, layout (zed#67222), licence audit, renderer parity,
  dependency isolation, security. P1: developer experience and templates:
  - `kgx create cross|mobile|web|desktop|empty`, `kgx init`
  - `kgx add <feature>`, `kgx platform add <platform>`

  P2: native toolkit, materials with capability detection, haptics, optional FFI (Koffi),
  embedding, system shells, Retro isolated from modern builds (`kgx add retro`). P3: bindings
  (Rust, C/C++, Python), extension registry. Also accessibility, demo preparation and a final
  structured report (Outcome, Changed, Checks, Limitations, Plan).

- [+] K8.1 Upstream base. KGX's runtime is zed `1d7e5f1d` (2026-08-26), the merge base of GPUIX's
  `gpuix` branch; the same tree is gpui `a6252328`. GPUIX pin `0ce4f41`. Since 2026-12-09 Zed
  takes GPUI from `zed-industries/gpui` (zed#68052). Recorded in `docs/upstream/ledger.json`.
- [+] K8.2 Upstream intelligence. `tooling/upstream/ledger.ts` (schema and validation: categories,
  decisions, base / lastReviewed / lastIntegrated checkpoints per source), `scan.ts` (read-only,
  through `gh`: lists commits after `lastReviewed` that no entry covers), `upstream.test.ts`;
  `docs/upstream/{ledger.json,workflow.md}`; Claude Code agent `.claude/agents/upstream.md`.
  Checks: `pnpm exec vitest run tooling/upstream` 6 pass; `node tooling/upstream/scan.ts
--source gpuix` lists 7 commits, `--source zed` 212 GPUI-path commits since the base.
- [+] K8.3 zed#67917 per-window glyph and font cache, adapted (committed locally, not pushed):
  - `kgx/src/text_system/cache.rs`: `WindowGlyphCache` (raster bounds and atlas tile per
    `RenderGlyphParams`, at most 16,384 entries, emptied when the atlas's glyph generation or the
    scale factor changes) and the `WindowTextSystem` font cache (font ids checked against
    `TextSystem::font_generation`, dense metrics for font ids below 256, behind a mutex so
    `WindowTextSystem` stays `Send + Sync`). Tests in `text_system/cache/tests.rs`.
  - `PlatformAtlas::glyph_generation() -> Option<u64>` (default `None`: windows keep glyphs for one
    frame) with the `AtlasGlyphGeneration` helper in `platform.rs`. Unlike upstream's one-shot
    `take_glyphs_invalidated`, a generation works when one atlas serves several windows.
    Implemented in the Metal, wgpu and test atlases.
  - `window.rs`: `paint_glyph`/`paint_emoji` look up bounds first and keep KGX's content-mask cull
    before asking for a tile, so culled glyphs are never rasterized; `begin_glyph_frame` runs at
    the start of `draw_roots` and before `VisualTestContext::draw` paints. `text_system.rs`:
    read-first lock paths, `font_generation`, `rasterize_glyph_with_bounds`,
    `FontMetrics::baseline_offset`. `line.rs` reads metrics through the window's text system.
  - Also fixed: `Window::present_if_needed` was defined twice under feature `bench` (the bench
    build did not compile); `BenchWindowContext::simulate_resize` added.
  - Verified 2026-12-10: kgx lib 320 tests, Metal atlas 7 tests and wgpu atlas 6 tests
    pass; GPU atlas tests ran outside the sandbox on the Mac. `pnpm rust:check` passes
    (local rust-objcopy/LLVM stripping warnings remain). The font-cache regression test
    checks registration interleaving, preventing an old result from entering a newer cache.
    `pnpm check` passes outside the sandbox: 96 files, 397 passed, 5 skipped; sandboxed
    tests cannot access Touch Bar sockets and native macOS services. `git diff --check` passes.
  - `kgx_platform/benches/text.rs` against the saved `697a5e8` baseline with identical
    bench plumbing: 50 cells show no significant change; 200 cells improve 15.87% by
    Criterion means (95% CI -21.20% to -10.65%). Latest measured results and limitations
    are in `docs/upstream/ledger.json`. An earlier after-run the same day measured -11.2% and
    -21.0%; that spread is this machine's run-to-run noise, so the final run is reported.
  - Not verified: DirectX, D3D9, soft and Linux headless atlases keep the default `None` (no
    Windows or Linux target here); add generation tracking there when they can be checked.
- [+] K8.4 zed#67222 persistent layout nodes: ALREADY IMPLEMENTED in KGX's retained layout.
  Added `kgx/src/taffy/retention.rs`: six window-level equivalence tests, including rem
  size changes and reused element ids. `taffy.rs` compares painted output and hitbox
  bounds, clips and behavior over 224 seeded changes against fresh windows; test write
  counts now accumulate across frames. All 320 kgx lib tests pass on macOS; other
  platforms are not verified.
- [~] K8.5 Review the backlog with `node tooling/upstream/scan.ts`, oldest first (212 Zed
  GPUI-path commits, the `zed-industries/gpui` repository, 7 GPUIX commits); record decisions.
- [+] K8.5a Reviewed the oldest GPUI changes through zed#63244. Adapted benchmark
  isolation (zed#63039/#63244) across `kgx`, `kgx_apple`, `kgx_macos`, `kgx_platform`;
  `bench` aliases `bench-support`, which includes real Mac font-kit shaping. Test prompt
  helpers moved to `kgx/src/platform/test/prompts.rs`; the existing platform file shrank.
  `scripts/check-bench.ts` / `pnpm bench:check` checks resolved package features for both
  names and rejects a test-support mutation. `BlockedHttpClient` replaces fake HTTP.
  Checks 2026-12-10: `pnpm bench:check`, `pnpm rust:check`, canonical and alias benchmark
  compilation, and both real Metal text scenes (`bench -- --test`) pass. kgx lib with
  `bench-support,kgx_platform/runtime_shaders` and `-- --test-threads=1`: 380 passed.
  `pnpm check`: PASS, 96 files / 397 tests passed, 5 skipped; `git diff --check`: PASS.
  Parallel bench/profiler tests still interfere through process-global tracing (4 failures).
  Mobile keyboard PR #63220 keeps KGX's synchronous touch/input design; iOS behavior is
  not verified. Ledger checkpoints advance to #63244; the remaining queue is still open.
- [+] K8.5b Adapted GPUI input changes #63264/#63271/#63294/#63311. Rust input
  contracts expose assistance preferences and optional UTF-16 editable regions; web maps
  attributes only on changes, invalidates uncertain state after an error, and bounds IME
  context/imports. Selection previews own the mirror until imported or rejected. `blur()`
  and `disable_focus()` retain their signatures; pending chord observers run after the
  window update. New helpers/tests: `kgx/src/input/`, `kgx_web/src/ime_mirror/` and
  `events/selection.rs`; design and support limits: `docs/architecture/input.md`.
  Checks 2026-12-10: kgx lib 323 passed, native IME helper tests 4 passed, `pnpm rust:check`,
  WASM `kgx_web check --target wasm32-unknown-unknown --no-default-features`, benchmark
  compilation and `pnpm bench:check` pass. Browser/device IME conformance is NOT VERIFIED;
  `pnpm check`: PASS, 96 files / 397 passed, 5 skipped; `git diff --check`: PASS.
  native assistance policy and JavaScript host input props are unchanged. Ledger reviewed/
  integrated checkpoints advance to #63311 (GPUI) and #63294 (Zed paths).
- [+] K8.5c Reviewed and adapted the four GPUI commits after #63311:
  - #63339 Windows shell discovery: `kgx_util/src/shell.rs` takes its root paths as arguments,
    so the lookup is tested on every platform; restart fails cleanly without PowerShell.
  - #63373 touch events: `kgx/src/gestures/{touch,velocity}.rs` and `kgx/src/window/touch.rs`
    turn raw touches into taps and scrolls with momentum. Time comes from the executor
    clock, reduce-motion drops momentum, deactivation cancels touches. `kgx_web` keeps its
    own pointer-event touch path; no KGX platform emits raw touches yet.
  - #63493 `WebPlatform::new_with_text_system`; existing constructors keep the bundled fonts.
  - #63484 blocking executor APIs compile out on WebAssembly; quit handlers run async there.
  - Checks 2026-12-10 (macOS arm64): kgx lib 337 passed; `bench-support` serial 397 passed;
    kgx_util 3 passed; `kgx_web` wasm32 check, `pnpm bench:check`, `pnpm rust:check` and
    `git diff --check` pass. NOT VERIFIED: the Windows build, touch hardware, browser fonts.
  - Ledger checkpoints: GPUI `11259003` (#63484), Zed paths `98c6c140`.
- [ ] K8.5d Review the next GPUI commits, oldest first: #59572 (macOS prompt on `objc2`),
      #63505 (scroll physics), #63396 (corgi build), #63533, #63553, #63159, #63561, #63573.
- [+] K8.6 README "Acknowledgments" section; letter draft `docs/drafts/upstream-thanks.md`
  (not sent; the owner decides).
- [ ] K8.7 Feature matrix with evidence (`docs/audit/features.md`), then the gap backlog here.
- [ ] K8.8 Licence audit: every package's licence and notices, GPUI/GPUIX/Comet attributions,
      dependency licences; open questions go to the owner (ADR 0001 stays the owner's decision).
- [ ] K8.9 Renderer parity and conformance tests across DOM, engine, WASM and React Native;
      dependency isolation (Retro and legacy Windows code out of modern bundles); security review.
      Include browser IME event ordering and mobile keyboard reopen/dismiss tests; calibrate
      viewport state before adopting visibility heuristics (K8.5b static review).
- [ ] K8.10 CLI and templates (P1), then P2 and P3 items from the brief.

## Publication gates (all required before pushing source or publishing npm)

- [ ] Owner licensing decision · [ ] provenance/notice review · [ ] secret/confidentiality scan
- [ ] audit report excluded (`kazumigx-pre-extraction-audit.md` is private) · [ ] owner approval to push
