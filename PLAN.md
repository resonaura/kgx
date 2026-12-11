# KazumiGX plan

Markers: `[ ]` open · `[~]` in progress · `[+]` implemented by a non-ChatGPT agent, awaiting review · `[x]` verified.

## Order of work (owner, 2026-12-10)

1. Done: Haus runs on alpha.1 and its `kgx` line is merged into Haus `main` (K5.2).
2. Now: K8.10 CLI and templates, with K8.12 app identity, K8.13 fonts and K8.14 unified logging
   (the owner's additions for what a built app ships with), then K8.11 toolkits for other
   languages.
3. Next: K5.3 (KGX independent of Haus) and K0.6 (CI on push and pull request).
4. Added by the owner, not yet ordered: themes K6.6 Acrylic, K6.7 Fluent, K6.8 Naomi;
   components K3.13 (HeroUI's set) and K3.14 (SwiftUI's set).
5. Later: K5.5 (legacy Windows host for outside apps), K8.7, K8.8, K8.9.
6. Then Phase 7 (WebRenderer), before the upstream backlog.
7. Then the atlas glyph-generation backlog (K8.3 follow-up: DirectX, D3D9, soft, Linux).
8. Last: the upstream backlog, K8.5d onward.

## Phase 0 — Repository and governance

- [+] K0.1 Sibling monorepo (pnpm 11, `packages/<group>/<name>`, turbo, oxlint, prettier, vitest)
- [+] K0.2 Public GitHub repo, now `resonaura/kgx` (created as `resonaura/kazumigx`, renamed in
  K0.7). Source is public since 2026-12-10; the owner allows pushing finished work
- [ ] K0.3 npm scope `@kgx` on npmjs.com: taken by someone else; the owner is negotiating for it
      (2026-12-10). Until then packages go only to the private registry (K0.8); nothing goes to npmjs
- [+] K0.4 Licensing (ADR 0001): Apache-2.0, the owner's decision of 2026-12-10, from the first
  release after 0.1.0-alpha.1 (alpha.0 and alpha.1 stay GPL). Root `LICENSE`, every manifest and
  SPDX header changed; zlog/ztracing follow zed#63573; the legacy packager ships no GPL notice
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
- [+] K0.9 Publish `@kgx/*` to the registry (account `resonaura`, registration closed). All
  packages, engine binaries included, go out through `.github/workflows/release.yml` (engine
  matrix: macOS arm64/x64, Linux x64/arm64, Windows x64/arm64; `linkedit.ts` on darwin;
  `build:web`). Published: 0.1.0-alpha.0 (from `bc6a06a`) and 0.1.0-alpha.1 (release run
  48681171974, from `697a5e8`) and 0.1.0-alpha.2 (run 48713087822, from `83b797a`: the first
  Apache-2.0 release; all 35 packages checked on the registry, `latest` points at it). The
  run's own tag push was refused (the token may not tag a commit that is no longer main's tip
  when its history touches a workflow); `v0.1.0-alpha.2` was pushed by hand and the step now
  tags through the refs API, unproven until the next release. Consumers: `.npmrc`
  `@kgx:registry=https://npm.rsnra.com/`
- [+] K0.6 CI on push and pull request (`.github/workflows/ci.yml`). `wasm` builds the browser
  bundle as `release.yml` does (Rust 1.97.1, pinned wasm-bindgen) and hands it to every job, since
  Studio's build imports it. `ts-gate`: typecheck, lint, format, architecture, aliases, shaders,
  theme snapshot. `rust-and-legacy` (Linux): `rust:check`, `bench:check`, `kgx_windows_legacy`,
  `kgx_charts`/`kgx_c`/`kgx_sdk` tests, then the Linux test addon and `pnpm test`. macOS: the test
  addon, `pnpm test`, `@kgx/native` and `@kgx/react` (both blocking), `templates:check --workspace`.
  Green on GitHub runners from `89cbdb0` (run 48867954739): unit tests 461 + 9 skipped on macOS
  and 105 of 110 files on Linux, where 5 skip because the Linux test renderer is a stub
- [+] K0.10 Engine JS tests (`pnpm engine:test`). The 4 `@kgx/native` and 38 `@kgx/react` test
  files never ran after extraction (the root Vitest include list swallowed them); both packages
  have their own config (2026-12-10). The last three failures were stale tests (2026-12-11): the
  img error predated the bottom-up pixel formats; the press-only test expected no mouseUp after a
  release outside, which the engine sends so a Pressable un-presses; the display-link test's
  unfocused window opened under another window, and macOS stops an occluded window's display link.
  It now skips locally with that reason when no wake arrives and stays strict on CI; the frame
  loop tests moved to `loop/frame.test.ts`. CI macOS: `@kgx/native` 23/23, `@kgx/react` 551/551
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
- [+] K1.6a Pin extraction to Haus `f66ab5a1` (was `d77fe0d7`, same tree) and port its mixed inset/drop shadow tests.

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
  The extractor now picks up the upstream ordering fix from `f66ab5a1` (was `d77fe0d7`). Linux/Windows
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
- [ ] K3.13 Components: everything HeroUI v3 offers that KGX lacks. Build a gap table of HeroUI's
      components (`heroui-react` docs) against KGX's control contracts and `@kgx/ui`, then add
      the missing ones as KGX contracts that every theme styles, on DOM, engine and React Native
- [ ] K3.14 Components from SwiftUI, the same way: a gap table of SwiftUI's views and controls
      (the macOS SDK's SwiftUI interface: `NavigationSplitView`, `Form`/`Section`, `Gauge`,
      `ColorPicker`, `DatePicker`, `Table`, `OutlineGroup`, `DisclosureGroup`, `ControlGroup`,
      `LabeledContent`, `Inspector`, `ShareLink`…) against KGX, then the missing components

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

## Phase 5 — Haus runs on KGX

State (2026-12-10): Haus `main` carries Haus on KazumiGX 0.1.0-alpha.1 (`7530c8bd`); every
other Haus branch was deleted after a full backup (`~/Downloads/haus-refs-2026-12-10.bundle`).
KGX `main` is pushed. 0.1.0-alpha.0 (from `bc6a06a`) and 0.1.0-alpha.1 (release run
48681171974, from `697a5e8`) are on the registry.

- [+] K5.0 Real fix for the macOS 27 addon load failure ("mis-aligned LINKEDIT string pool":
  string table offset % 8 == 4 from an odd indirect-symbol count; Apple ld and rust-lld both).
  Release CI runs `tooling/native/linkedit.ts` on the macOS binaries before upload (it moves
  an aligned copy of the string table to the end when other data follows it). Verified
  2026-12-10: the registry's `@kgx/native-darwin-arm64@0.1.0-alpha.0` loads on macOS 27.0
  with no local fixes (`KazumiGXRenderer` present)
- [+] K5.1 Haus fixes after the extraction: none missing. The extraction source is Haus
  `f66ab5a1` (`docs/migration/extraction-manifest.md`), Haus's last UI commit; later Haus
  commits touch only scripts. Spot diff (names normalised, CRLF ignored) of the legacy Windows
  files from `ba72e878`, `57e8cbf7`, `e7eaa298`, `030fc844`, `461ee3fe` and `93580b8f`: identical
- [+] K5.2 Haus consumes KGX from the registry (Haus plan P70) and is merged into Haus `main`
  (`7530c8bd`, alpha.1). Owner rules: no re-exports, `Kgx*` names, platform features in KGX, Haus
  keeps its layouts. Checks and builds pass; not verified: the apps on devices and a full Haus
  `pnpm check` (needs OpenSSL 3). Evidence: `docs/migration/evidence.md`.
- [+] K5.3 KGX independent of Haus: dropped "originally developed as part of Haus" headers, renamed
  public `Haus*` exports (`HausUiProvider`, `HausCard`, …) to `Kgx*`, removed `*aliases.ts` twins
  (`pnpm aliases` checks zero `Haus*` exports), renamed `--haus-*` CSS vars/`data-haus-*` attrs to
  `--kgx-*`/`data-kgx-*`, `haus` palette → `kazumi`, `haus.ui.ir/v1` → `kgx.ui.ir/v1`, fixtures,
  snapshots and docs (`PRESERVATION.md` wire ids `haus.*.v1` kept). Haus stays green on alpha.1;
  next Haus upgrade must update `--haus-*`, `data-haus-*`, and `Theme.haus`/`preset('haus')`
- [+] K5.4 Generic features moved from Haus into KGX: desktop platform layer, Electron host,
  theme tokens, terminal theme, web components (`@kgx/ui/web`), duplicated tests, compositor
  doc. Not verified: `@kgx/ui/web` in a real browser. Evidence: `docs/migration/evidence.md`.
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

- [+] K6.0 WASM canvas host, content-host node bridge and `composeKit` (`309667c`):
  `components/ui/src/primitives/node-bridge.ts` draws through the content host first;
  `renderers/canvas/src/web.tsx` (`./web`, `KGX_WEB_CANVAS_HOST`) gives the WASM engine a browser
  canvas, so the WebGL2 shader draws in WASM Studio; `themes/base/src/compose.ts`
  (`composeKit(looks)`) and `kit.ts` on it. Left: a test for `composeKit` (it has none); 2D,
  Three.js, charts and Three drag in WASM mode; rebuild the local WASM bundle (`build:web`) to
  drop a hand edit of its import name (a gitignored build output)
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
- [ ] K6.6 Acrylic theme: the Windows 10 look (Fluent Design, acrylic surfaces, reveal highlight).
      Styles every contract (as K6.2); window material through `@kgx/platform-materials` with
      capability detection. No Microsoft assets bundled (fonts, icons, wallpapers): system fonts
      when present, open fallbacks otherwise
- [ ] K6.7 Fluent theme: the Windows 11 look (Fluent 2, Mica and acrylic, rounded geometry),
      same rules as K6.6
- [ ] K6.8 Naomi theme: a HeroUI-style look as KGX's own theme (K6.1 removes the `heroui` theme;
      the library itself returns through Phase 7). Style basis: ResoStage (`~/resostage/ui`:
      HeroUI v3, Tailwind 4, framer-motion; its own styles in `ui/src/styles` and
      `ui/src/index.css`). Keep HeroUI's MIT notice wherever its tokens are reused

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
- Pushing finished, checked work is allowed (owner, 2026-12-10); scan each push range for
  secrets, the private audit report and AI attribution first. Forbidden without a separate owner
  yes: publishing packages, emails, contacting upstream teams, changing KGX's licence. Never: destructive git, fabricated benchmark numbers, stubs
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
- [+] K8.3 zed#67917 per-window glyph and font cache, adapted (`277bbc4`). Atlases report a glyph
  generation, so one atlas serves several windows; culling still runs before rasterization.
  Text bench: 200 cells −15.87% (95% CI −21.20% to −10.65%), 50 cells unchanged. Not verified:
  DirectX, D3D9, soft and Linux atlases. Evidence: `docs/migration/evidence.md`, the ledger.
- [+] K8.4 zed#67222 persistent layout nodes: already implemented by KGX's retained layout; six
  window-level equivalence tests in `kgx/src/taffy/retention.rs`. Evidence:
  `docs/migration/evidence.md`.
- [~] K8.5 Paused by the owner until last (order item 8). Review the backlog with
  `node tooling/upstream/scan.ts`, oldest first, and record decisions. Left on 2026-12-10: 204
  Zed GPUI-path commits, about 370 in `zed-industries/gpui` (a superset), 7 in GPUIX.
- [+] K8.5a zed#63039/#63244 benchmark isolation: feature `bench-support` (`bench` stays an
  alias), `pnpm bench:check`. Evidence: `docs/migration/evidence.md`.
- [+] K8.5b #63264/#63271/#63294/#63311: text input configuration, editable ranges and IME
  selection ownership on the web. Browser and device IME NOT VERIFIED. Evidence:
  `docs/migration/evidence.md`.
- [+] K8.5c #63339/#63373/#63493/#63484: Windows shell discovery, touch recognizer, application
  web fonts, blocking executor APIs gated on WebAssembly. NOT VERIFIED: the Windows build,
  touch hardware, browser fonts. Evidence: `docs/migration/evidence.md`.
- [ ] K8.5d Review the next GPUI commits, oldest first: #59572 (macOS prompt on `objc2`),
      #63505 (scroll physics), #63396 (corgi build), #63533, #63553, #63159, #63561, #63573.
- [+] K8.6 README "Acknowledgments" section; letter draft `docs/drafts/upstream-thanks.md`
  (not sent; the owner decides).
- [ ] K8.7 Feature matrix with evidence (`docs/audit/features.md`), then the gap backlog here.
- [ ] K8.8 Licence audit for Apache-2.0 (ADR 0001): every dependency's licence (no GPL, LGPL
      or AGPL in shipped code), notices for GPUI, GPUIX and ported code, a generated
      `THIRD_PARTY_NOTICES.md` per published package; open questions go to the owner.
- [ ] K8.9 Renderer parity and conformance tests across DOM, engine, WASM and React Native;
      dependency isolation (Retro and legacy Windows code out of modern bundles); security review.
      Include browser IME event ordering and mobile keyboard reopen/dismiss tests; calibrate
      viewport state before adopting visibility heuristics (K8.5b static review).
- [~] K8.10 CLI and templates (now). Extend `apps/cli` (K4.2). Design: ADR 0002 (proposed:
  templates ship in the CLI, pinned to its version; `@kgx/cli` published with each release):
  - [+] `kgx create <dir> --template web|empty` (2026-12-10): layered templates in
    `apps/cli/templates`, `@kgx/*` pinned to the CLI's release, `.npmrc` and pnpm settings
    included, never overwrites; `@kgx/cli` joins the release. `pnpm templates:check` creates,
    installs and builds each template (web and empty pass on alpha.1; the web app renders and
    counts in a browser).
  - [+] Template `desktop` (2026-12-10): `render()` from `@kgx/react` in a native window,
    `bun --hot` in development, `bun build --compile` through the new `@kgx/native/bun` plugin
    (moved from Haus's build script). `pnpm templates:check --workspace` packs the workspace
    with the locally built engine; the desktop template installs, typechecks and compiles, and
    the executable opens its window and mounts (macOS arm64; the window was not inspected by
    eye). Windows and Linux NOT VERIFIED. Haus switches to `@kgx/native/bun` once a release
    carries it.
  - [+] Template `mobile` (2026-12-10): Expo 58, React Native 0.88, the KGX mobile renderer
    inside the safe area. On 0.1.0-alpha.2 it installs, typechecks and exports iOS and Android
    bundles; the iOS source map has one React, one React Native, one react-native-svg and all
    178 KGX modules from `dist`. Runs on a device or simulator NOT VERIFIED.
  - [+] Template `cross`, `kgx platform add`, `kgx init` and `kgx add` (2026-12-10): `cross`
    workspace (`app/`, `web/`, `desktop/`, `mobile/`, root `kgx.json` + Metro config);
    `kgx platform add <web|desktop|mobile>` converts single-target projects preserving user edits;
    `kgx init` configures React apps; `kgx add` adds themes/charts/terminal/haptics/touchbar and
    isolated `retro` (`legacy/`). `pnpm templates:check --workspace` passes all 5 templates;
    device and Windows/Linux runs NOT VERIFIED.
  - Then the remaining P2 and P3 items from the brief: native toolkit, materials with
    capability detection, haptics, optional FFI (Koffi), embedding, system shells, extensions.
- [+] K8.11 Toolkits for other languages (owner, 2026-12-10, ADR 0005 proposed): Python, C++, C#,
  Go and Rust over one C99 ABI (`kgx_c`) and shared Rust chart core (`kgx_charts`). Exported 8
  theme families (30 variants, `@kgx/host` parity); `kgx_charts` supports 8 chart types in Mizu
  by default, SVG/PNG/RGBA/PDF 1.4 and `StreamChart` (2.8x–19.6x faster than TS on 100k pts,
  macOS arm64); `bindings/python` (PyO3/maturin, NumPy/pandas, Jupyter, UI/headless windows),
  `bindings/cpp` (C++17), `bindings/csharp` (.NET 8), `bindings/go` (cgo), and
  `crates/engine/packages/sdk` (Rust). Verified macOS arm64 (`pnpm check`, Cargo/C99/C++17/
  Python/C#/Go suites); Windows/Linux and live GUI windows NOT VERIFIED. Publishing gated.
- [+] K8.12 App identity (owner, 2026-12-10): one place in a project describes the app, and every
  build target writes it where its platform looks, so a fresh build is complete. Design in an
  ADR first; generators are unit-tested; each OS stays NOT VERIFIED until run there.
  - Metadata: display and short name, identifier (bundle id, AppUserModelID, desktop id),
    version and build, description, company or creator, copyright, homepage, category. Written
    to Info.plist, Windows VERSIONINFO (legacy too), Linux `.desktop` and AppStream, Expo
    `app.json` (iOS, Android), the web manifest and `<title>`.
  - Icons: the KazumiGX logo (the owner's, in `assets/brand/`: 1024 px PNG, a 16–256 px ICO of
    32-bit PNG entries, a 1024 px ICNS) is the brand and every template's default. A project overrides with one PNG and may add its own `.icns` (macOS),
    `.ico` (Windows) and per-size PNGs (Linux); missing formats are generated at build time.
    Targets: the macOS bundle, the Windows exe, Linux hicolor, iOS and Android, web favicons.
  - Legacy Windows reads only BMP icon entries: take 4-, 8-, 16- and 24-bit images from the
    `.ico` when it has them, otherwise generate them (quantize, dither) from the best image.
  - An optional resource-only Windows DLL holds every icon (app, documents, folders) for shell
    registrations, legacy Windows included.
  - File associations: document types (extensions, MIME and UTI, icon, role, description) to
    Info.plist document and exported types, Windows registration (installer and per user),
    shared-mime-info and `.desktop` MimeType on Linux, Android intent filters where possible.
  - Container folders: macOS packages (bundle documents) and Windows and Linux folder icons.
  - [+] Slices done (2026-12-10, ADR 0003 proposed): `@kgx/identity` with `kgx.json`, the icon
    pipeline (legacy BMP depths included) and every platform's writers; template wiring across
    web (`@kgx/identity/vite`), desktop (`prepareDesktop()`), mobile (`app.config.ts`) and empty;
    binary `.res` writer/reader matching `llvm-rc` resource-for-resource and accepted by
    `llvm-cvtres`; resource-only PE32 `icons.dll` parsed cleanly by `llvm-readobj` and emitted by
    `prepareDesktop()` / `prepareLegacyWindows()`; `host-legacy/build.rs` consuming
    `KGX_LEGACY_RES`; folder icons (`windowsDesktopIni`, `linuxDirectoryEntry`,
    `applyFolderIcon` verified on real macOS Finder); Windows file-association `.reg` scripts and
    on-request `HKCU` registration (`registerWindowsUser` / `unregisterWindowsUser`).
    `pnpm templates:check --workspace` passes for all four templates; the macOS bundle opens its
    window and mounts (arm64). Windows (modern and legacy 95/2K/XP), Linux, iOS and Android
    runtime runs NOT VERIFIED.
- [+] K8.13 Fonts (owner, 2026-12-10, ADR 0004 proposed): an app ships its own fonts on every
  target and still reaches system fonts everywhere, Windows 95 included.
  - `@kgx/identity`: `fonts[]` in `kgx.json` + `schema.json` (static and variable weights), binary
    header check (`inspectFontBytes`), `@font-face` CSS + `fonts.json` + `registerWasmFonts` wired
    into `@kgx/identity/vite`, Expo `expo-font` + `expoFontMap`, desktop `loadProjectFonts`, and
    `@kgx/identity/bun` (`kgxFontsBunPlugin` for `virtual:kgx-fonts`). No Microsoft fonts bundled.
  - Engine & React: `@kgx/react` `render(node, { fonts })` registers app fonts before initial
    mount; `listFonts()` exposed across N-API, `TestKazumiGXRenderer`, WASM (`registerFont` +
    `listFonts`), and `host-legacy`.
  - Legacy Windows: `kgx_cosmic_text::legacy_fonts` resolves real available sans/serif/monospace
    fallbacks; `kgx_windows_legacy::fonts` adds `LegacyTextSystem` with per-process GDI loading
    (`AddFontMemResourceEx` on Win2000+, private temp file + `AddFontResourceExA`/`AddFontResourceA`
    cleaned up on drop on Win95/98/ME) and GDI `EnumFontFamiliesExA`/`W` enumeration.
  - Verified: `pnpm build`, `pnpm check`, `fonts.test.tsx` (5/5 on macOS arm64), `kgx_cosmic_text`
    (1/1), `kgx_windows_legacy` `--test fonts` (3/3), `kgx-native` native + `wasm32` check,
    `host-legacy` check. Live Windows (modern and 95/2K/XP), Linux, iOS, Android, and browser WASM
    runs NOT VERIFIED.
- [+] K8.14 Unified logging (owner, 2026-12-10): Haus-style logs across all of KGX —
  `HH:MM:SS.mmm  LVL  [module]  message` with ANSI 256-color badges and module colors, built-in
  credential redaction, error formatting, throttling, ring-buffer history and subscriptions, and
  configurable sink/level (`KGX_LOG_LEVEL`, `KGX_LOG_COLOR`, `NO_COLOR`, browser-safe defaults).
  - `@kgx/log` (`packages/core/log`, rank 0, zero dependencies) wired into `@kgx/react`,
    `@kgx/native` (`cpu-throttle`), `@kgx/platform-materials` (preserving
    `configurePlatformLogger`), `@kgx/touchbar`, and `@kgx/renderer-native` (`canvas`).
  - Matching Rust formatters in `crates/engine/packages/native/src/logging.rs` (custom
    `env_logger` formatter with `KGX_LOG_LEVEL` / `KGX_LOG_COLOR` / redaction) and
    `crates/engine/runtime/crates/kgx_web/src/logging.rs` (WASM browser console).
  - Verified: `pnpm build`, `pnpm check` (106 test files, 459 passed), `@kgx/react`
    `render.test.tsx` + `automation-protocol.test.ts` (27 passed), `kgx-native` `logging::tests`
    (2 passed), `kgx_web` `wasm32-unknown-unknown` check, and live macOS `Desktop.app` output.
    Browser WASM runtime and Windows/Linux native engine logs NOT VERIFIED on those targets.

## Publication gates (npmjs, PyPI, NuGet, crates.io, or a stable 1.0)

The source is public and alpha packages are on the private registry (K0.2, K0.9).

- [+] Owner licensing decision: Apache-2.0 (K0.4) · [ ] provenance and notice review (K8.8)
- [+] Secret and confidentiality scan before every push (done for each push since 2026-12-10)
- [+] The audit report `kazumigx-pre-extraction-audit.md` stays private (never committed)
