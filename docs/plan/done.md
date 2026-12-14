# KazumiGX plan: implemented items

Items moved out of `PLAN.md` on 2026-12-11 to keep the plan to open work. They keep their
IDs and markers: `[+]` is implemented by a non-ChatGPT agent and awaits review, `[x]` is
verified. Open and in-progress items, the order of work and the gates stay in `PLAN.md`.

## Phase 0 — Repository and governance

- [+] K0.1 Sibling monorepo (pnpm 11, `packages/<group>/<name>`, turbo, oxlint, prettier, vitest)
- [+] K0.2 Public GitHub repo, now `resonaura/kgx` (created as `resonaura/kazumigx`, renamed in
  K0.7). Source is public since 2026-12-10; the owner allows pushing finished work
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

## Phase 5 — Haus runs on KGX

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

## Phase 6 — Themes and kit

- [+] K6.0 WASM canvas host, content-host node bridge and `composeKit` (`309667c`):
  `components/ui/src/primitives/node-bridge.ts` draws through the content host first;
  `renderers/canvas/src/web.tsx` (`./web`, `KGX_WEB_CANVAS_HOST`) gives the WASM engine a browser
  canvas, so the WebGL2 shader draws in WASM Studio; `themes/base/src/compose.ts`
  (`composeKit(looks)`) and `kit.ts` on it. Left: a test for `composeKit` (it has none); 2D,
  Three.js, charts and Three drag in WASM mode; rebuild the local WASM bundle (`build:web`) to
  drop a hand edit of its import name (a gitignored build output)

## Phase 8 — Audit, upstream and ecosystem (owner brief 2026-12-10)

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
- [+] K8.5a zed#63039/#63244 benchmark isolation: feature `bench-support` (`bench` stays an
  alias), `pnpm bench:check`. Evidence: `docs/migration/evidence.md`.
- [+] K8.5b #63264/#63271/#63294/#63311: text input configuration, editable ranges and IME
  selection ownership on the web. Browser and device IME NOT VERIFIED. Evidence:
  `docs/migration/evidence.md`.
- [+] K8.5c #63339/#63373/#63493/#63484: Windows shell discovery, touch recognizer, application
  web fonts, blocking executor APIs gated on WebAssembly. NOT VERIFIED: the Windows build,
  touch hardware, browser fonts. Evidence: `docs/migration/evidence.md`.
- [+] K8.6 README "Acknowledgments" section; letter draft `docs/drafts/upstream-thanks.md`
  (not sent; the owner decides).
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
- [+] K8.12a The KazumiGX icon by default (owner, 2026-12-12): a `kgx.json` without `icon` uses
  exact copies of `assets/brand` (PNG, ICO, ICNS) that ship in `@kgx/identity`; an explicit icon
  wins, and a missing explicit file stays an error. `expoConfig` defaults to the identity's PNG;
  the mobile template and the launch and Android probes rely on it. Checks 2026-12-12:
  `test/defaults.test.ts` (the brand bytes through `readIconSources`, Expo and a macOS bundle;
  custom icons and the missing-file error) and `pnpm check` PASS (141 files, 749 tests, 6 skipped).

## Phase 9 — One app source, system APIs, packaging, every language

- [+] K9.2d1c macOS open-URL/open-file: native `src/launch` buffers before AppKit starts;
  `onOpenUrls` detaches on disposal; app adapter parses/queues. Fixed Bun workspace embedding.
  Checks 2026-12-12: Rust (2), native JS (24), `check:native`, `check:native:launch` PASS:
  cold/warm URLs and files through LaunchServices, ordered delivery, one process and teardown.
  Temporary app/scheme removed. Rerun 2026-12-12 with the other slices: Rust `launch` (2),
  `check:native` (6 of 6) and `pnpm check` PASS (141 files, 749 tests, 6 skipped).
- [+] K9.1a1 `kgx catalogue` for components (owner, 2026-12-12: every popular language, no
  duplicated code, TypeScript the only source). `apps/cli/src/catalogue` reads packages with the
  project's TypeScript 7 API: components, aliases, props as language-neutral types (named types
  once, recursive ones by reference), literal defaults, events, slots, subtrees and callbacks
  inside values, ref methods, and TypeScript-only props with reasons. `pnpm catalogue` writes
  `bindings/catalogue.json` and `bindings/coverage.md`: 142 components from `@kgx/ui`,
  `@kgx/charts` and `@kgx/terminal`, 135 usable from other languages, 1906 props, events and
  slots crossing and 55 TypeScript-only. Design: `docs/architecture/catalogue.md`. Checks
  2026-12-12: `apps/cli/test/catalogue.test.ts` (a fixture with every case, and the drift check
  against the committed catalogue through `kgx catalogue --check`).
- [+] K9.1a2 Services in the catalogue: a package names its service root in `package.json`
  (`"kgx": { "services": "AppHost" }`); each service lists its values, calls (async or not) and
  subscriptions, told apart by shape, nested services dotted. `@kgx/app`: 14 services, 51
  members, none TypeScript-only. Checks 2026-12-12: the fixture's service root (calls, an `on…`
  call, subscriptions with and without awaited listeners, a nested optional service, a callback
  that stays in TypeScript) and the drift check with `@kgx/app` included.
- [+] K9.1b1 UI protocol v1 in `@kgx/runtime`: the message set, transactional patches over
  host-chosen ids (the failing op named, the tree unchanged), callbacks as events with the last
  patch's sequence, ref calls, catalogue-gated services with subscriptions and awaited replies,
  render errors reported, and MessagePack and JSON codecs that need no `TextEncoder`. Checks
  2026-12-12: 28 conformance tests through a fake host, including real `KgxButton` and
  `KgxSwitch` and the real catalogue's services against an `AppHost`.

### K9.10 — Native window slices

- [+] K9.10a1 macOS window ownership, shared frame pump and close notifications. Resume of
  the `062df3a` checkpoint: per-window paint snapshots; React teardown after native close;
  idempotent close and failed-open cleanup. `@kgx/react` exposes the imperative handle as
  a prerequisite for the runtime. Verification in `crates/engine/packages/react/verify/`;
  `docs/architecture/windows.md` records the boundary and remaining isolation work.
  Checks 2026-12-12 (macOS arm64): release native build, `pnpm engine:js`, `pnpm check`
  (785 passed, 6 skipped), `pnpm engine:test` (30 native JS + 554 React passed),
  strict probe typecheck and `check:windows` PASS. The real probe closes intermediate and
  final windows through AppKit, checks each owner's notification and React cleanup, then
  observes successful process exit from its parent. Fixed a late frame request touching a
  closed window, pre-init error compatibility and AppKit terminating before final cleanup.
  Exact commands and build-environment warnings: `docs/architecture/windows.md`.
- [+] K9.10a2 Isolate every window's interaction and incremental-paint state. Inspection
  found thread-local scroll handles, virtual-list states, text-selection registries and
  previous-frame replay logs that still assume one window on the UI thread. Add regression
  cases with overlapping host ids, alternating paints, scrolling, selection and events.
  The original no-focus `cmd-w` failure is fixed by a2c; AppKit close-button and menu
  paths close only the intended owner. The slices below await owner review; remaining
  platform and embedding runtime verification is tracked separately by a3.
  - [+] K9.10a2a View-owned scroll handles, virtual-list queues and scroll-id registry;
    native, embedded, WASM and test-renderer consumers use the same owner. Verify two real
    windows with overlapping element/scroll ids and alternating scroll/repaint operations.
    Implemented in native `src/renderer/scroll.rs`, `scroll_state.rs`, the view/build context,
    embedded controls and test renderer; regression in React `verify/scroll.ts` (the old
    binding fails at the first window's scroll). Checks 2026-12-12: release native build,
    embedded and WASM compile checks, strict probe typecheck, `check:windows` (including
    concurrent list queues, scroll-bound geometry, missing ids and neighbor disposal),
    `pnpm engine:test` (30 native JS + 554 React) PASS. Runtime on other OSes, embedded C
    and browser WASM remain NOT VERIFIED; selection/replay proof is recorded in a2b.
  - [+] K9.10a2b Per-window paint/replay, selection, highlights and other interaction
    registries. Window-owned typed state replaces text/bounds/replay/ordinal singletons;
    native, embedded, WASM and test-renderer consumers identify their window explicitly.
    React `verify/paint.ts` reproduces the old cross-window selection failure and checks
    both selection directions, link press/release isolation, mixed native/retained active
    highlights, separate cached logs and exact full-render/replay RGBA pixels with a replay
    counter assertion. Native capture now draws a fresh frame using normal cache policy.
    Checks 2026-12-12: release native build, embedded/WASM compile checks, 37 Rust search
    tests, strict probe typecheck, `check:windows`, `pnpm engine:test` (30 + 554) PASS.
    Commands and limitations: `docs/architecture/windows.md`. Other OSes, live embedded C
    and browser WASM are NOT VERIFIED; no-focus command proof is recorded in a2c.
  - [+] K9.10a2c Menu/keyboard actions with no focused element. The root div's handlers
    were below the no-focus dispatch target. `Window::on_window_action` and native
    `src/renderer/menu.rs` register window commands on the root dispatch node each frame,
    without focusing a host element. A child can consume or propagate an action normally.
    Checks 2026-12-12: core focus/consumption/propagation/blur regression, release native
    build, embedded/WASM compile checks, strict probe typecheck, `check:windows` (injected
    `cmd-w`, actual AppKit menu validation and close across alternating windows), and
    `pnpm engine:test` (30 + 554) PASS. Exact commands: `docs/architecture/windows.md`.
    Physical keyboard delivery and menu flashing remain NOT VERIFIED under K9.12.

- [+] K9.10a3a Real macOS keep-running with no windows, then reopen in the retained
  application, restore last-window quit and observe final cleanup and process exit.
  React `verify/windows.ts` closes the sole window through AppKit, waits through several
  frame-pump turns with no windows, checks owner cleanup and a live tick, opens three
  windows again, then restores default quit. Strict probe typecheck and `check:windows`
  PASS (2026-12-12), including final cleanup and successful process exit.

- [+] K9.10a3b Real embedded ownership and lifecycle on macOS. Native
  `examples/windows.rs` checks three real renderers with overlapping ids, independent painted
  text/bounds/selection, intermediate closure, empty-app reopen and final normal shutdown.
  It reproduced an orphaned window after owner drop. Both native/embedded destructors now
  dispose their window through `src/windowing/dispose.rs`; `ApplicationHandle::try_update`
  (core `src/app/embedded.rs`) defers disposal from another window's callback until a safe tick.
  Native `src/test_renderer/paint.rs` extracts the affected queries without growing inherited
  large files; its declaration follows the class so napi-rs retains the exact JS export name.
  `cabi/tests/windows.c` independently links the C ABI and proves native window visibility,
  individual `kgx_window_free` cleanup and final AppKit close/normal process exit. The C ABI
  header documents application-thread disposal and handle lifetime; signatures are unchanged.
  The C ABI lockfile synchronizes the native package's existing `objc` edge without upgrades.
  Checks 2026-12-12: release embedded example + execution, release C ABI library + C99 host
  compile (`-Wall -Wextra -Werror`) + execution, default release binding, exact constructor/
  paint-query exports, core busy-update/recovery and focus/action tests, `check:windows`
  and `pnpm engine:test` (30 + 554) PASS. Exact commands
  and environment warnings: `docs/architecture/windows.md`. Other OSes remain NOT VERIFIED
  under K9.10a3c; this proves multiple windows in one runtime, not K9.11 runtime isolation.
