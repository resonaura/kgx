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
- [ ] K4.4 Benchmarks

## Phase 5 — Haus runs on KGX (owner order 2026-12-10: first this, then K5.3, then Phase 6–7)

Handoff state (2026-12-10): Haus branch `kgx` (from `ee45dc1a`), all migration work uncommitted
(Haus commits wait for the owner). KGX `main` pushed. 0.1.0-alpha.0 is published (35 packages,
tag `latest`) from `bc6a06a`; the first attempt lost its macOS arm64 job to GitHub runner
capacity and passed on a re-run of that job.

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
- [~] K5.2 Haus consumes KGX from the registry (Haus plan P70), branch `kgx` in Haus.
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

  Done on Haus branch `kgx` (`f1aa713e`, `20be7860`; local, not pushed): framework sources and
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
  Still to do: next alpha (owner), then Haus moves to it, imports `@kgx/terminal/theme`, drops
  the Metro rule and reruns `desktop:build`; full `pnpm check` on a machine with OpenSSL 3.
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

## Publication gates (all required before pushing source or publishing npm)

- [ ] Owner licensing decision · [ ] provenance/notice review · [ ] secret/confidentiality scan
- [ ] audit report excluded (`kazumigx-pre-extraction-audit.md` is private) · [ ] owner approval to push
