# KazumiGX plan

Markers: `[ ]` open · `[~]` in progress · `[+]` implemented by a non-ChatGPT agent, awaiting review · `[x]` verified.

Implemented items (`[+]`, awaiting review) live in [`docs/plan/done.md`](docs/plan/done.md) under
the same phase headings since 2026-12-11; their IDs stay valid. This file keeps open work.

Legacy parity (owner, 2026-12-11): every KGX feature works on legacy Windows too. Where the OS
lacks a capability, KGX supplies it (its own code, a sidecar, a remote host) instead of dropping
the feature; only what is physically impossible is reported unsupported, with the reason. KGX's
own encryption is approved for this (built from audited primitives; ADR 0007 §6).

## Order of work (owner, 2026-12-10; updated 2026-12-11)

1. Done: Haus on alpha.1, merged into Haus `main` (K5.2); K5.3, CI (K0.6), engine JS tests
   (K0.10), app identity, fonts and logging (K8.12–K8.14).
2. Now: K8.10 CLI and templates. Its remaining P2 and P3 items continue as Phase 9 (owner,
   2026-12-11). Proposed order (the agent's; the owner may reorder): one app source K9.2–K9.4,
   packaging K9.8–K9.9, IPC and side processes K9.6–K9.7, native modules K9.5, then every
   language K9.1. Haus follows with its plan items P71–P73.
3. Owner update, 2026-12-12: K3.13 (expanded core & extended component catalogue) follows the
   current K9.1b2 runtime conformance milestone, then resume K9.1. Other additions not yet ordered:
   themes K6.6 Acrylic, K6.7 Fluent, K6.8 Naomi; components K3.13 and K3.14 (declarative views,
   containers and charts); unified cross-process hotkeys and menu feedback K9.12 (owner, 2026-12-12).
4. Later: K5.5 (legacy Windows host for outside apps), K8.7, K8.8, K8.9.
5. Then Phase 7 (WebRenderer, and WebView K7.7–K7.10), before the upstream backlog.
6. Then the atlas glyph-generation backlog (K8.3 follow-up: DirectX, D3D9, soft, Linux).
7. Last: the upstream backlog, K8.5d onward.

## Phase 0 — Repository and governance

- [ ] K0.3 npm scope `@kgx` on npmjs.com: taken by someone else; the owner is negotiating for it
      (2026-12-10). Until then packages go only to the private registry (K0.8); nothing goes to npmjs

## Phase 3 — Renderers and components

- [~] K3.13 Complete the expanded core and extended component catalogue in `@kgx/ui` and `@kgx/charts` (owner, 2026-12-12).
  Reuse existing KGX controls, charts, primitives, services and theme contracts across DOM,
  native/WASM engine and React Native. Every component follows the selected theme with live
  switching, pluggable vector icon providers, custom theme-aware overlay scrollbars, and
  dedicated single-component Studio pages.
  - [~] K3.13a Catalogue inventory and architecture documented in `docs/architecture/components/catalogue.md`.
  - [~] K3.13b Implement core & extended components through KGX primitives and shared contracts:
    - [~] K3.13b1 Nested multi-ring circular charts in `@kgx/charts` + union-prop catalogue extraction (`K3.13b1a`).
    - [~] K3.13b2 `Separator` composing `Divider` and `Skeleton` (`K3.13b3`) using Box, materials and motion ports.
    - [~] K3.13b4 Core button, form, date/time, color, collection, navigation, feedback, display, and overlay families.
    - [~] K3.13b5 Advanced workspace, data grid, agenda, file tree, kanban, chart compositions, AI and voice surfaces.
    - [~] K3.13b6 Pluggable multi-pack `KgxIconProvider` (23 built-in vector icon libraries) and universal theme-aware animated overlay `KgxScrollbar` (`scrollbarContract` across all theme families, `style.layout.scrollbar` / `ScrollView` / overflow `Box`).
  - [~] K3.13c Multi-theme runtime switching across all components and Studio single-component pages.
  - [~] K3.13d Consolidated verification across UI, charts, renderers, Studio, WASM, and `pnpm check`.
- [~] K3.14 Declarative layout, container, navigation, control, collection, and mark-based chart
  components (`VStack`, `HStack`, `ZStack`, `Spacer`, `GroupBox`, `Section`, `ControlGroup`,
  `LabeledContent`, `LazyVStack`, `LazyHStack`, `LazyVGrid`, `LazyHGrid`, `ViewThatFits`,
  `NavigationStack`, `NavigationSplitView`, `TabView`, `Inspector`, `Toggle`, `Picker`,
  `SecureField`, `TextEditor`, `Gauge`, `ProgressView`, `Menu`, `ShareLink`, `HelpLink`,
  `AsyncImage`, `ContentUnavailableView`, `OutlineGroup`, `List`, `ConfirmationDialog`,
  `TimelineView`, `Canvas`, and declarative `Chart` + marks over `@kgx/charts`), integrated into
  the standard `@kgx/ui`, `@kgx/charts`, and Studio categories with zero separate grouping.
  - [~] K3.14a Platform-sized settings controls, ticked and range sliders, Spotlight, and caret defaults.
  - [~] K3.14b File browser views, sidebar, folder artwork, window controls, desktop menus and Studio accents.
  - [~] K3.14c Progressive scroll edges, adaptive accent colors and a typed file manager with a pluggable filesystem.

## Phase 4 — Compiler, CLI, tooling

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

- [~] K6.1 Remove the shadcn and HeroUI themes (`packages/themes/{shadcn,heroui}`, Studio
  families, docs, notices, `components/ui/src/generated/heroui-recipes.ts` if only they use
  it). Their libraries come back through WebRenderer (Phase 7), not as themes
- [~] K6.2 Every theme except Mizu styles every contract with its own look (Luna from XP.css,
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
- [~] K6.8 Naomi theme: a HeroUI-style look as KGX's own theme (K6.1 removes the `heroui` theme;
  the library itself returns through Phase 7). Style basis: ResoStage (`~/resostage/ui`:
  HeroUI v3, Tailwind 4, framer-motion; its own styles in `ui/src/styles` and
  `ui/src/index.css`). Keep HeroUI's MIT notice wherever its tokens are reused

## Phase 7 — WebRenderer and WebView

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

WebView (owner, 2026-12-11; ADR 0009): a `<WebView>` for content the app does not control (OAuth,
payments, docs, third-party dashboards, any URL), backed by a real browser engine per platform
with its capabilities reported, never stripped to the weakest platform. WebRenderer stays for the
app's own content; arbitrary URLs never fall back to it.

- [ ] K7.7 `<WebView>` API in `@kgx/ui` (src/html, navigation policy, events, history, typed
      message bridge, injected scripts, storage partition, permissions from `kgx.json`
      capabilities, `capabilities`, fallback with "open in browser") and native child-view mode
      with WKWebView (macOS) and the Electron engine. Done when an OAuth-style page loads,
      navigates under an allowlist and exchanges bridge messages on both engines on macOS.
- [ ] K7.8 Engines on the other platforms: WebView2 (Windows 10/11; 7/8.1 when present),
      WebKitGTK (Linux), `react-native-webview` (iOS, Android), sandboxed `<iframe>` (web), and
      MSHTML as the offline last resort on Windows 95–8.1. Each NOT VERIFIED until run on its
      platform.
- [ ] K7.9 Texture mode where the engine allows it (WebView2 composition controller, CEF
      off-screen, WPE WebKit), so a web view clips, rounds, blurs and layers like any element.
- [ ] K7.10 Optional engines selectable in `kgx.json`: CEF everywhere it runs, Servo as an
      experiment. Never a default.
- [ ] K7.11 The CDP engine (ADR 0009): one backend that drives a Chromium over the DevTools
      protocol (screencast frames into a KGX texture, input, navigation, bridge). First with a
      user-installed Supermium on Windows XP–8.1; verify that it runs headless with CDP on XP.
      Supermium states no licence (2026-12-11), so it is not bundled; asking its author for terms
      is the owner's call.
- [ ] K7.12 Remote engine for systems with no current engine (Windows 95/98/ME/2000, and 3.11
      if it ever becomes a target): `kgx-webhost` (a K9.7 sidecar) runs headless Chromium on a
      machine the user owns and serves the CDP engine over `@kgx/ipc` remote mode; frames as
      delta rectangles reduced to the client's colour depth; K9.6's secure channel and
      pairing, so old clients need no TLS of their own. Done when a Windows 98 VM logs
      in to a current OAuth page through a web host on the LAN.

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

- [~] K8.5 Paused by the owner until last (order item 8). Review the backlog with
  `node tooling/upstream/scan.ts`, oldest first, and record decisions. Left on 2026-12-10: 204
  Zed GPUI-path commits, about 370 in `zed-industries/gpui` (a superset), 7 in GPUIX.
- [ ] K8.5d Review the next GPUI commits, oldest first: #59572 (macOS prompt on `objc2`),
      #63505 (scroll physics), #63396 (corgi build), #63533, #63553, #63159, #63561, #63573.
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
  - The remaining P2 and P3 items continue in Phase 9: system APIs and shells (K9.2), FFI and
    native modules (K9.5), embedding and other languages (K9.1), extensions (K9.5 modules).
    Materials and haptics capability detection stay here, reported through K9.2's `supported`.
- [+] K8.11 Toolkits for other languages (owner, 2026-12-10, ADR 0005 proposed): Python, C++, C#,
  Go and Rust over one C99 ABI (`kgx_c`) and shared Rust chart core (`kgx_charts`). Exported 8
  theme families (30 variants, `@kgx/host` parity); `kgx_charts` supports 8 chart types in Mizu
  by default, SVG/PNG/RGBA/PDF 1.4 and `StreamChart` (2.8x–19.6x faster than TS on 100k pts,
  macOS arm64); `bindings/python` (PyO3/maturin, NumPy/pandas, Jupyter, UI/headless windows),
  `bindings/cpp` (C++17), `bindings/csharp` (.NET 8), `bindings/go` (cgo), and
  `crates/engine/packages/sdk` (Rust). Verified macOS arm64 (`pnpm check`, Cargo/C99/C++17/
  Python/C#/Go suites); Windows/Linux and live GUI windows NOT VERIFIED. Publishing gated.
  Superseded by K9.1 (owner, 2026-12-11: components and charts are never rewritten per
  language; ADR 0006). `kgx_charts` is frozen (fixes only) and goes, with its bindings, once
  charts render and export through the runtime. The C ABI and theme export stay.

- [+] K8.15 Machines without a GPU (owner, 2026-12-24): why windows ran at about one frame a second,
  what a frame costs on a CPU, and levels of effects. Design and numbers:
  `docs/architecture/software.md`.
  - Checks 2026-12-24: `cargo test -p kgx --lib` (423), `-p kgx_soft` (21), clippy of `kgx_soft`,
    `kgx_linux` and `kgx_compositor` for Linux, the type-check of `kgx_windows_legacy` for
    `i686-pc-windows-msvc`, and in CI real windows on Wayland and X11 without a GPU
    (`kgx_compositor/tests/clients/cpu.rs`) PASS. Real old machines NOT VERIFIED.
  - [ ] K8.15a Run it on real systems: a Linux desktop without a GPU, the GDI presenter on Windows XP
        to 7, and frames of `kgx_windows` on WARP, with their times.
  - [ ] K8.15b `kgx_windows` on a software adapter still redraws and presents the whole window with
        shaders. Decide with the numbers of K8.15a whether `kgx_soft` takes over there.
  - [ ] K8.15c Browsers without WebGL draw nothing. `kgx_soft` in WebAssembly with a canvas 2D
        presenter would give them the slow path.

## Phase 9 — One app source, system APIs, packaging, every language (owner, 2026-12-11)

The owner's direction: the whole KGX library and every capability from any language, with
TypeScript as the only source (no ports, no transpiling components); one desktop source for the
native engine and Electron, with platform code easy to isolate; KGX wrappers for system APIs as
the default but never a ceiling (native modules per platform in their own languages or through
TypeScript FFI); an IPC and datagram toolkit and side processes for every platform, ResoStage
style; and KGX's own packaging config for every system and engine instead of
`electron-builder.yml`. Designs: ADR 0006 (languages), 0007 (app source, modules, IPC, side
processes), 0008 (packaging). Every new package needs a real consumer (templates, Haus).

- [~] K9.2 `@kgx/app` (ADR 0007 §1–2): one host port (windows, lifecycle, menus, tray, dialogs,
  clipboard, notifications, secure storage, appearance, haptics, Touch Bar, updater, file
  associations, power) with `supported` per OS and engine, adapters for native, Electron,
  web and mobile built from the existing platform packages. Done when the `desktop` template
  runs the same `app/` on the native engine and on Electron, and both pass the same tests.
  Split into slices, each accepted on its own (K9.4 landed first and supplies `platform`):
  - [+] K9.2a The port and the native adapter: services for window (title, activate, minimize,
    zoom, fullscreen, size, insets), clipboard text, notifications, open and save dialogs,
    secure storage and appearance; each reports `supported` with a reason, and an
    unsupported call throws `UnsupportedError` naming service, OS and engine. A
    conformance suite in `@kgx/app/testing` that every adapter runs; `@kgx/app/native`
    passes it against the engine's test renderer and `@kgx/platform-desktop`.
    - `AppHost`, `Support`, `UnsupportedError` and `unavailable*()` services for adapters;
      `createNativeAppHost` builds each service from the renderer methods it has (the test
      renderer lacks window chrome and notifications, so those report it), fans notification
      responses out to every listener, credits notifications to the app id, and registers
      support with `platform.has()`. The app passes `@kgx/platform-desktop` in for the save
      panel and the OS keyring (a run-time package lookup fails in `bun build --compile`
      executables, as a probe showed), so `@kgx/app` has no dependency that pulls the engine
      into web apps; without it dialogs and secure storage say what to pass. Appearance is unsupported: the engine has no API for it.
    - Checks: `@kgx/app` 57 tests, with the conformance suite run against a full fake
      renderer, a partial one, and the engine's real test renderer on macOS, and every entry
      loaded under Node's type stripping (the CLI runs from source; a parameter property broke
      it once). A web project built from the template installs neither `@kgx/native` nor
      `@kgx/platform-desktop`; it still gets koffi through `@kgx/ui` → `@kgx/haptics`, as before.
    - NOT VERIFIED: the real save panel and OS keyring through `desktop` (tests inject both so they
      never open a panel or touch the keychain; to verify by hand in K9.2e), a real window.
  - [~] K9.2b `@kgx/app/electron`: the same services in the main process and a preload bridge
    on `@kgx/host-electron`'s sender-checked IPC, so renderer code calls the port unchanged;
    passes the conformance suite, and on macOS in a real Electron window.
    - [+] K9.2b1 Local adapter and IPC: `packages/hosts/app/src/electron` (main, preload,
      renderer, fixed/validated protocol, errors and cleanup), optional Electron peer; the root
      entry stays browser-safe. `ElectronIpcRouter` also rejects subframes and returns an
      idempotent per-handler disposer. Tests exercise the shared suite through serialized IPC,
      unsupported services, malformed requests, asynchronous errors and notification cleanup.
      Checks 2026-12-11: `pnpm check` PASS (118 files, 552 passed, 5 skipped); focused app/host
      suites 108 passed. `pnpm --filter @kgx/app --filter @kgx/host-electron build` and
      `pnpm templates:check --workspace --template web --keep` PASS. The installed web app has
      no Electron, `@kgx/native` or `@kgx/platform-desktop`, including transitive dependencies.
    - [~] K9.2b2 Real-window conformance: `pnpm --filter @kgx/app check:electron` runs
      `packages/hosts/app/verify` on Electron 44.11.6. Observed 2026-12-11: 7/8 suite checks,
      renderer isolation, title change, the binary-file round trip and another window's rejection
      pass; notification
      delivery FAILS with `UNErrorDomain error 1`. The check retains the failure and a screenshot;
      no assertion is disabled. Real dialogs/keyring (the check injects a memory store) stay
      NOT VERIFIED for K9.2e; Windows/Linux runs NOT VERIFIED. Overall K9.2b remains `[~]`.
      Rerun 2026-12-11 by a second agent: the same 8/9 checks pass and notifications fail
      with `UNErrorDomain error 1` (`UNErrorCodeNotificationsNotAllowed`: macOS has not allowed
      the unbundled dev `Electron.app` to notify). That is a System Settings permission on the
      owner's Mac, not an adapter fault; rerun after the owner allows Electron, or in K9.2e's
      packaged app.
  - [~] K9.2c `@kgx/app/web` (Clipboard, Notification and file APIs, `supported: false` with a
    reason elsewhere) and `@kgx/app/mobile` (Expo modules); both pass the suite.
    - [+] K9.2c1 Portable file dialogs: `app/src/port/files.ts`, `native/files.ts` and the
      Electron adapters implement opening names/bytes and saving bytes, with independent
      support. `dialogs.files` is optional; `fileDialogs(host)` handles older adapters and bridge
      descriptions. Existing OS-path methods and wire operations keep their contracts.
      Save snapshots bytes before a picker or queued bridge can observe caller mutations.
      Tests: 7 file cases pass (real temporary files, 2 MiB binary IPC, empty files, cancellation,
      errors, partial support, old adapters and both mutation regressions). A disposable
      `bun build --compile` probe reads/writes real files with injected pickers. Electron's actual
      isolated preload also moves binary bytes both ways; OS panels and keyring NOT VERIFIED.
      Checks 2026-12-11: `pnpm check` PASS (119 files, 563 passed, 5 skipped), including the
      new strict `pnpm --filter @kgx/app typecheck:files`; `pnpm --filter @kgx/app build`,
      `pnpm templates:check --workspace --template web`, and `git diff --check` PASS.
      Design/limits: `docs/architecture/files.md`. Web/Expo implementations remain c2/c3 below.
    - [+] K9.2c2 Web adapter: `app/src/web` and `/web/worker` implement Clipboard,
      notifications (window or app-owned service worker), appearance and portable files.
      Unsupported desktop controls, OS paths and keyring retain typed reasons. Permission
      denial, failed delivery/I/O, picker cancellation, mutation races and teardown are tested;
      the shared clipboard check no longer prints unexpected clipboard contents in failures.
      Checks 2026-12-11: `pnpm check` PASS (124 files, 613 passed, 5 skipped), including 48 web
      tests and all eight shared checks in constructor/worker/insecure environments; strict
      DOM and service-worker typechecks pass. `pnpm --filter @kgx/app build`,
      `pnpm templates:check --workspace --template web` and `git diff --check` PASS.
      `pnpm --filter @kgx/app check:web` PASS in Chromium without Node/preload: actual HTML
      input/FileList binary import, committed OPFS write/read, Clipboard round trip, matchMedia
      changes, session-denied permission and real worker transport with a simulated click.
      The rerun failed at the clipboard step whenever another app held the OS focus (the async
      Clipboard API needs a focused document); `verify/web.ts` now turns on CDP focus
      emulation, and `check:web` passes all 10 steps with the real OS clipboard.
      Design/limits: `docs/architecture/web.md`. OS picker interaction, successful OS notification
      delivery/clicks, Firefox/Safari and mobile devices NOT VERIFIED; cold starts belong to K9.2d.
    - [~] K9.2c3 Mobile adapter over Expo modules and conformance; device runs stay explicit.
      - [+] K9.2c3a Local adapter: `packages/hosts/app/src/mobile`, `/mobile` export and
        `docs/architecture/mobile.md`. Expo Clipboard, SecureStore, DocumentPicker/FileSystem
        and Notifications plus React Native Appearance/Platform bind without wrappers.
        Missing APIs retain typed unsupported reasons; native errors, binary snapshots,
        app/account namespaces, notification permission/order races and teardown are tested.
        Import avoids SDK 58.0.17's catch-all `File.pickFileAsync` cancellation path. Directory
        export rejects existing names; native overwrite UI and crash-atomic writes are not promised.
        Checks 2026-12-11: `pnpm check` PASS (127 files, 656 passed, 5 skipped), including
        42 mobile tests and strict actual SDK interface compatibility; eight shared checks
        run for iOS, Android and missing modules. `pnpm --filter @kgx/app check:mobile` PASS:
        package build and four real Metro bundles (iOS/Android, development/production)
        through public root, `/mobile` and `/testing` exports.
        `pnpm templates:check --workspace --template web --keep` and `git diff --check` PASS;
        the installed web graph contains no Expo SDK, React Native, Electron, native engine or
        platform-desktop packages. Native execution remains c3b.
      - [~] K9.2c3b Native execution: actual clipboard/keystore, file-provider UI, notification
        delivery/actions and teardown. Probe/build/AVD helpers: `verify/android/README.md`.
        Isolated API 30 arm64/Hermes APK: ten shared checks, empty text, persistent secrets,
        binary provider I/O, appearance, notification action and pending-picker disposal PASS.
        Open: immediate dismiss can precede foreground presentation; fix/retest the tray effect.
        iOS (no simctl/Xcode) and physical-device permission prompts remain NOT VERIFIED.
  - [~] K9.2d Lifecycle and shell services: single instance, deep links, open-file, quit,
    menus, tray, Touch Bar, haptics, materials, updater, file associations and power events,
    wrapping `@kgx/platform-desktop`, `@kgx/touchbar`, `@kgx/haptics` and
    `@kgx/platform-materials`. Split into slices, each accepted on its own:
    - [~] K9.2d1 Lifecycle and launch: `lifecycle` (quit, before-quit listeners awaited with a
      bound), `instance` (single-instance lock; a second launch's arguments reach the first)
      and `launch` (deep links and files, including the cold-start ones, queued for the first
      listener).
      - [+] K9.2d1a/b The port and every adapter. `AppHost` gains the three services (required;
        `@kgx/app` is unreleased), `LaunchQueue`, `QuitListeners` and `parseLaunchArguments`
        (declared schemes only, existing files only, no flags, no single-letter schemes).
        Native: `tryAcquireProcessOwner` (new in platform-desktop, null when held) plus a local
        socket or named pipe whose random address sits in the private state directory;
        `installQuitHook` (new) takes macOS's quit over; `terminated()` for the frame loop.
        Electron: `captureElectronLaunch(app)` before ready (open-url/open-file, argv,
        second-instance without the app path and Chromium flags, every before-quit held once);
        the bridge forwards launches and second launches and waits for the renderer's
        before-quit listeners. Mobile: React Native `Linking`; web: unsupported with reasons.
        Design: `docs/architecture/lifecycle.md`.
        Checks 2026-12-11: `pnpm check` PASS (132 files, 689 passed, 5 skipped); mutation of the
        instance reply fails 4 of 5 instance tests. `pnpm --filter @kgx/app check:electron` on
        Electron 44: the argv deep link and a real second launch's link reach the renderer in
        order, and quitting through the port waits for the renderer listener (PASS); exit 1
        only from the known notification permission (K9.2b2). The first run found a real bug
        (Chromium flags before the app path in a second instance's argv), fixed with a test.
        `check:mobile` PASS (four Metro bundles, `Linking` typed against React Native 0.88,
        whose `getInitialURL` may resolve undefined).
        NOT VERIFIED: Windows and Linux by hand (named pipes, `LockFileEx`), the macOS quit hook
        in a real native window, Electron open events in a packaged app, mobile devices.
    - [~] K9.2d2 Power events, the application menu and the tray. Owner, 2026-12-11: context
      menus are drawn by `@kgx/ui` (`ContextMenu`) on every engine, so `AppHost` has no
      context-menu service; the application menu is native where the OS has one, and on Windows
      (and Linux without a global menu) shown at the top of the window.
      - [+] K9.2d2a The port (`applicationMenu`, `tray`, `power`; `parseAppMenu`, `parseMenu`,
        `parseTrayOptions`) and Electron (`Menu`, `Tray`, `nativeImage`, `powerMonitor`, choices
        and events over the bridge); web and mobile unsupported with reasons. Design:
        `docs/architecture/shell.md`. Also fixed: before-quit listeners started a microtask
        late, which made a K9.2d1 test wait out its 5-second bound and fail under load.
        Checks 2026-12-11: `pnpm check` PASS; four mutations each fail a test;
        `check:electron` on Electron 44: application menu read back from Electron with its
        accelerator and its item at the renderer, a tray icon from canvas PNG bytes and its
        menu item at the renderer, a `powerMonitor` lock event at the renderer (clicks through
        Electron's `MenuItem.click`); exit 1 only from the notification permission (K9.2b2).
        NOT VERIFIED: Electron on Windows and Linux, real sleep/lock/power-source changes.
      - K9.2d2b Native engine application menu.
        - [+] K9.2d2b1 macOS menu bar: `KazumiGXRenderer.setApplicationMenu(json)` and
          `onApplicationMenu` (`src/menu_bar/`; roles, accelerators as key bindings replaced
          with each menu, disabled items AppKit cannot re-enable, Edit roles typing their
          shortcut), the native adapter, and `pnpm check:native`. Checks 2026-12-11: Rust unit
          tests (3) PASS; `check:native` in a real engine window PASS (menu bar read back from
          AppKit, a choice through `performActionForItemAtIndex:` reaches JavaScript, replacement
          drops the old menu). Found and fixed on the way: a disabled item showed enabled, and a
          split napi impl block renamed the class. Built locally with
          `kgx_platform/runtime_shaders`. NOT VERIFIED: a pointer or shortcut choosing an item;
          the Linux and Windows builds of the crate (CI compiles them).
        - [ ] K9.2d2b2 Windows and Linux: the menu drawn at the top of the window with `@kgx/ui`
              (owner, 2026-12-11), roles run through the engine.
        - K9.2d2b3 Linux system menu bars for Electron and the native engine alike (owner,
          2026-12-11): one DBusMenu exporter in a Node process, registered with
          `com.canonical.AppMenu.Registrar` by X11 id, or by process on native Wayland, which
          YuzuOS (the owner's GNOME Shell extension, `~/gnome`) matches.
          - [+] K9.2d2b3a `@kgx/platform-desktop`: a D-Bus client (`src/dbus/`) and
            `openSystemMenuBar` (DBusMenu v3, registrar handover, `processMenuWindowId`). Checks
            2026-12-11: 20 unit tests (the Hello call against bytes laid out from the
            specification, a big-endian message, a stand-in bus on a Unix socket); CI run
            48931781049 on a real session bus: GLib's `gdbus` read the layout, clicked items,
            read `Version` and introspected, and the menu followed registrars leaving and
            arriving. Found on the way: items in a disabled submenu could be chosen. NOT
            VERIFIED: a real global menu bar (YuzuOS, Plasma) showing it.
          - [+] K9.2d2b3b Electron: on Linux the menu Electron built is served over DBusMenu,
            registered for the process (Electron's own export, X11 with libdbusmenu-glib only,
            keeps the X11 window's registration); items run through `MenuItem.click`, so roles
            act on the host window; shortcuts as Electron binds them on Linux. Opened from
            `desktop.openSystemMenuBar`; without a session bus the window keeps its menu and the
            adapter warns once. Checks 2026-12-11: unit tests on a fake Electron Menu. NOT
            VERIFIED: Electron on Linux (X11 or Wayland) with a real global menu bar; the
            in-window bar stays shown until K9.2d2b3d settles when to hide it.
          - [ ] K9.2d2b3c Native engine on Linux: the window's X11 id through napi, roles run by
                the engine, the menu exported as in Electron.
          - [+] K9.2d2b3d YuzuOS on the owner's GNOME 51.1 laptop (owner's
            go-ahead 2026-12-11), in a private headless GNOME Shell and profile as YuzuOS's own
            smoke test does: a Node process with a GTK window on Wayland and the exporter; YuzuOS
            matched it by process id, showed headings, shortcut, disabled items and separator,
            and a choice reached the exporter. The scratch folder was removed afterwards.
          - [ ] K9.2d2b3e An Electron app itself in YuzuOS, and hiding the in-window bar while
                the global one shows the menu; KWin's `org_kde_kwin_appmenu` later.
      - [ ] K9.2d2c Native engine tray (macOS status item, Windows notification area, Linux
            StatusNotifierItem) and power events.
    - [ ] K9.2d3 Touch Bar, haptics and materials over the existing platform packages.
    - [ ] K9.2d4 Updater (the engine's signed-bundle feed; Electron's) and file associations
          at run time (registration itself is packaging, K9.8).
  - [ ] K9.2e The `desktop` template on the app shape: one `app/` run by the native engine and
        by Electron, with one test file run against both (the acceptance above).
- [ ] K9.3 Host modules (ADR 0007 §3): `*.host.ts` runs in-process on the native engine and in
      Electron's main process behind a generated, validated preload proxy. Done when the
      template's file and keyring access works on both engines with no IPC code in `app/`, and a
      test proves the proxy rejects malformed arguments.
- [+] K9.4 Platform isolation (ADR 0007 §4): OS and engine file suffixes in the Bun, Vite and
  Metro plugins, export conditions, `platform.has()`, and a `kgx check` that fails when a
  platform file does not satisfy its base interface. Done ahead of K9.2, which builds on it.
  - New `@kgx/app` (`packages/hosts/app`): suffixes `.macos` … `.web` and `.electron`, `.legacy`
    (no `.native`: Metro reserves it); a Bun build plugin, a Bun preload for `bun --hot` (Bun
    1.4 runs runtime `onResolve` only for the entry, so base files are redirected at load), a
    Vite plugin, `withKgxPlatform` for Metro; `kgx-<os>[-<engine>]` conditions; `platform`
    with detection (Bun, Node, Electron main and renderer, React Native, browser) and
    deny-by-default `has()`. A platform file importing its own base is an error everywhere.
  - `kgx check`: a generated conformance file (each platform file against `typeof` its base,
    top-level literals widened) and one `tsc` run per target with `moduleSuffixes`, using the
    project's TypeScript.
  - Templates: desktop and cross/desktop build with the plugin and preload it in `dev`/`start`;
    web and cross/web use the Vite plugin; cross/mobile's Metro config adds the conditions.
  - Checks: `@kgx/app` 26 tests, CLI 19 (`kgx check` pass, fail, unknown target), workspace
    `pnpm test` 114 files (493 passed, 5 skipped), `pnpm typecheck` 34/34, `pnpm build` 34/34,
    `templates:check --workspace` desktop, web and cross ok. In a generated desktop project, a
    `src/tray.macos.ts` was picked by the dev preload and the build, and `kgx check` passed it
    and then failed it with the missing export named. CI run 48882620048 then failed the
    desktop and cross template builds: under Bun, the folder lookup added after the local
    template check stat'ed `kgx.json/index.macos.tsx` and Bun throws ENOTDIR where Node does not.
    Fixed (folders only when one exists, ENOTDIR read as absent) with a Bun regression test that
    fails on the pushed code; every template rechecked afterwards.
  - NOT VERIFIED: Windows and Linux runs of the plugins (CI runs the unit tests on Linux), the
    mobile template on a device, Electron renderer detection in a real Electron window.
- [ ] K9.5 Native modules (ADR 0007 §5): `@kgx/ffi` over koffi (first prove koffi under Bun) and
      `bun:ffi`; `kgx native add --lang rust|c|cpp|swift|objc|csharp` with build, signing and
      bundling for both engines; Expo modules for iOS and Android. Done when one example module
      per language loads on the native engine and Electron on macOS; other OSes NOT VERIFIED
      until run there.
      Owner, 2026-12-12: ResoStage (a C++/JUCE core, Objective-C helpers, plug-in editors, UDP
      telemetry) must feel at home. So, on top of loading:
  - [ ] K9.5a One interface, every side: a module declares its API once (TypeScript types read by
        the catalogue IDL), and KGX generates the TypeScript facade and the native stubs (C++
        header, Rust trait, Swift protocol, C# interface); no hand-written glue on either side.
  - [ ] K9.5b The hot path: zero-copy buffers (audio blocks, meters, frames) shared with
        JavaScript, calls from native threads queued onto the JS thread, streams with
        backpressure, and cancellation; measured against koffi and napi.
  - [ ] K9.5c Native views in KGX windows: a module's `NSView`/`HWND`/X11 or Wayland surface
        (a JUCE or VST/AU plug-in editor) hosted inside a KGX layout node that sizes, clips and
        focuses it.
  - [ ] K9.5d The same module from both engines, from the runtime's languages (K9.1) and as a
        sidecar (K9.7) without changing it; rebuild-and-reload in `kgx dev`.
- [ ] K9.6 `@kgx/ipc` (ADR 0007 §6): Unix sockets, named pipes, TCP, WebSocket; framing,
      request/response, events, streams, cancellation, backpressure; UDP unicast, broadcast and
      multicast with telemetry and discovery helpers; owner-only sockets and per-launch tokens;
      the secure channel for every remote link (Noise, X25519, ChaCha20-Poly1305 from audited
      libraries: Monocypher in C for the legacy host, `snow`, `@noble`), with Noise test vectors
      and C/Rust/TypeScript interop tests. CI runs its tests on Linux, macOS and Windows; the
      legacy host's build (Winsock) runs in a Windows 98 or XP VM before it counts.
- [ ] K9.7 `@kgx/sidecar` (ADR 0007 §7): `sidecars` in `kgx.json`; ready handshake, restart,
      health, shutdown, dying with the parent, session ids and epochs, logs into `@kgx/log`,
      explicit remote mode; sidecar SDKs in C/C++, Rust, Go, Python and C#. Done when a C++ and a
      Rust example sidecar start, report ready, stream UDP telemetry, restart after a kill and
      stop with the app.
- [ ] K9.8 Packaging config (ADR 0008): `capabilities` and `package` in `kgx.json` and its
      schema, overrides, all-problems validation, `kgx package --dry-run`, the capability table.
      Done when Haus's `electron-builder.yml` is expressible in full (Haus P73).
- [ ] K9.9 Packaging backends (ADR 0008): KGX-written zip, tar.gz, deb, pacman, AppImage and asar;
      official tools for dmg, pkg, rpm, NSIS, MSI, MSIX and signing; the legacy packager as a
      backend; a temporary electron-builder backend until each format has its own. Golden tests
      for every backend; a format counts only after it installs, launches and uninstalls on its OS.
- [~] K9.10 Windows from the main process (owner, 2026-12-12): any number of windows, created in a
  line and driven from the main process, on every engine and from every language.
  - [~] K9.10a The native engine opens any number of windows in one process and closes any of
    them on request; a window the user closes is reported to its owner, and the app quits
    with its last window unless told to keep running. The former single-window macOS ownership
    is replaced in a1; interaction and incremental-rendering isolation is a2.
    Split into independently verifiable slices (2026-12-12):

    Completed slices K9.10a1, K9.10a2 (a–c), K9.10a3a and K9.10a3b await owner review;
    their changed paths, checks and limitations are in [the completed plan](docs/plan/done.md)
    and [native window architecture](docs/architecture/windows.md).

    - [~] K9.10a3 Verify the embedded renderer, real keep-running/reopen behavior, and every
      other OS (including legacy Windows). The macOS React, Rust embedded and C ABI probes
      pass (a3a–b); each remaining operating system still needs its own runtime evidence.
      - [ ] K9.10a3c Runtime verification on Windows, Linux and legacy Windows; record each
            available platform separately and preserve unverified gaps.

  - [ ] K9.10b `openWindow(<View/>, options)` in `@kgx/react` returns a handle (render, title,
        focus, minimize, close, `closed`), and a declarative `<Window>` renders its children in
        another window while sharing the main tree's state and context; a window list, focus
        order and remembered position and size.
  - [ ] K9.10c `@kgx/app`'s window service for many windows (`windows.open`, `list`, `current`),
        with the Electron adapter at parity (a `BrowserWindow` per KGX window, the same calls).
  - [ ] K9.10d Parent and child windows, modal sheets, per-window menus, always-on-top and
        utility panels (a virtual keyboard, a plug-in editor beside the main window).

- [ ] K9.11 Any number of instances at once (owner, 2026-12-12): several processes of one app side
      by side (single instance stays opt-in), each with its own data directory, sockets, ports
      and locks keyed by an instance id, never a fixed port or a shared lock file; several
      runtimes in one process (`kgx_runtime_create` again and again, isolated); native-engine
      and Electron instances together. Done when a test starts three instances at once and each
      runs, saves and quits on its own.
- [ ] K9.12 Unified commands and hotkeys across the application (owner, 2026-12-12).
      One convenient registration, rebinding and handling API for the main process, every window,
      child/sidecar and explicitly joined sibling process, and native modules in C++ or any supported
      language (ResoStage's C++/JUCE core is a required consumer). A shortcut handled anywhere must
      activate the same command and give visible feedback in its menu item, including a polished
      flash/highlight when the key is pressed. Native and Electron use the same command contracts;
      this is not a separate shortcut implementation in each language or process.
  - [ ] K9.12a Design the command registry and routing contract in an ADR: stable command ids,
        app/window/process/session and OS-global scopes, focus/context precedence, enabled/checked
        state, repeat/key-up/chords, keyboard layouts and IME/text-input rules, conflicts and
        remapping, registration/disposal and loss of a process. Distinguish an application-wide
        binding from an OS-global registration; report each platform's capabilities and reasons.
  - [ ] K9.12b One host dispatcher for native and Electron: route commands to the intended
        handler regardless of which KGX window or joined process has focus. Prevent duplicate
        handling through menu accelerators, window listeners and IPC; preserve normal text editing.
        Explicitly authorized sibling processes join the app/session registry; simultaneous app
        instances remain isolated unless deliberately grouped (K9.11). Define coordinator ownership,
        handover and registration cleanup when a module/process dies.
  - [ ] K9.12c The same typed command/shortcut API through the catalogue and generated language
        bindings (K9.1), native modules (K9.5), IPC (K9.6) and sidecars (K9.7). Callbacks from native
        threads reach the proper host thread; no hand-written per-language glue. A C++ module and
        a separate C++ side process register and handle commands through this API in the consumer.
  - [ ] K9.12d Menus bind command ids, labels, shortcuts, enabled and checked state to the
        registry. Keyboard or remote-process activation produces the same menu feedback as local
        activation, without executing the command twice. Native menu highlighting where available;
        themed in-window feedback where KGX draws the bar; respect reduced motion and accessibility.
        Trace feedback to the correct window/menu and document actual global-menu API limitations.
  - [ ] K9.12e Prove with real keyboard input on native and Electron: two windows, a child
        process, an explicitly joined sibling and a C++ native module; exactly one intended handler,
        correct focus/conflict/rebinding behavior, cleanup/restart, and visible menu feedback.
        Include ordinary editing/IME and OS-global shortcuts while the app is unfocused. Verify on
        each supported OS, including legacy targets; unrun systems remain NOT VERIFIED. Tests and
        recordings/pixel evidence must cover actual menu feedback, not only synthetic clicks.

- [~] K9.1 Every component in every language (ADR 0006): the runtime with the catalogue bundled.
  Owner, 2026-12-12: taken up next; the fastest option with every feature and legacy targets,
  TypeScript the only source. ADR 0006 revised: bytecode bundles, in process
  first, QuickJS-ng then Hermes.
  - [+] K9.1b2 The runtime bundle: `@kgx/runtime`, the catalogue components, `@kgx/app`
    services and `@kgx/react` surfaces in one script (Bun build, no Node APIs), a frame
    transport (length-prefixed MessagePack over stdio) so the conformance cases run through
    bytes, and headless surfaces on the native test renderer.
    - [+] K9.1b2a Build one VM-safe script with the catalogue component registry, AppHost
      service access and engine React surface support; reject Node-only dependencies in the
      artifact and execute it with injected host ports, without Node globals.
      - [+] K9.1b2a1 `@kgx/react/portable` and the `kgx-vm` export condition expose
        renderer-injected roots, hooks and controls. The host entry keeps all 78 runtime
        exports. Checks 2026-12-12: `pnpm engine:js`, `check:portable` (browser IIFE in a VM
        without Node/WASM/text codecs, shared root/context identity), strict probe typecheck,
        `pnpm engine:test` (30 + 554), `pnpm check` (785 + 6 skipped) and diff check PASS.
        Paths/boundary: engine React `src/{index,portable}.ts`, `verify/portable/`, package
        exports; `docs/architecture/protocol.md`. Full catalogue bundle remains a2–a3.
      - [+] K9.1b2a2 Portable canvas/terminal and image backend ports keep Skia/OpenGL and
        image decoding in the host. Ordinary entries retain real automatic backends; VM
        entries accept explicit ports. Checks 2026-12-12: real VM Skia/ImageData/resize,
        ANSI truecolor/Unicode terminal/search/selection and macOS OpenGL readback/PNG PASS
        (`pnpm --filter @kgx/runtime check:ports --hardware`); canvas/terminal 17 tests,
        image decoding/failure 2 tests, nested release export conditions, runtime typecheck,
        architecture and `pnpm check` (788 + 6 skipped) PASS. Paths:
        canvas and native renderer portable/node entries and image port, runtime
        `verify/ports*`; `docs/architecture/protocol.md`. QuickJS and other OS NOT VERIFIED.
      - [+] K9.1b2a3 The browser IIFE contains all 142 catalogue components and 14 service
        descriptors, SHA-256 of exact catalogue bytes, AppHost access and native React surfaces.
        Paths: runtime `build/bundle.ts`, `src/bundle/`, `verify/bundle.ts` and scripts;
        `docs/architecture/protocol.md`. `build:bundle`, runtime typecheck and
        `check:bundle --native` PASS (VM without Node globals, digest, service read/denial,
        real native render/patch/hit-test event/unmount), `pnpm build` and `pnpm check`
        (788 + 6 skipped) PASS. macOS CI now runs the VM probes (remote run NOT VERIFIED).
        Full byte conformance and simultaneous
        offscreen roots remain b2b–c; QuickJS/Hermes and other OS NOT VERIFIED.
    - [+] K9.1b2b Length-prefixed MessagePack byte transport and stdio launcher; cover split
      and coalesced frames, malformed payloads, size limits, EOF and failure propagation.
      - [+] K9.1b2b1 Bounded streaming frame codec (`src/codec/frame.ts`, public exports)
        uses a four-byte big-endian length and an 8 MiB default limit. Split/coalesced input,
        owned buffers, malformed/oversized frames, every incomplete EOF boundary, nesting,
        consumer/reentrant failure and non-finite floats are covered. Runtime tests 39 PASS;
        runtime typecheck and diff check PASS. Fixed the reproduced MessagePack NaN/Infinity
        decoder gap. Milestone: `pnpm check` 799 + 6 skipped, runtime build and real-native
        bundle probe PASS. VM byte-session proof remains b2b3.
      - [+] K9.1b2b2 Stdio adapter/launcher with ordered output, backpressure, bounded queues,
        stream errors and cleanup on EOF/failure.
        - [+] K9.1b2b2a `Runtime.whenIdle()` tracks ref/service calls, observes asynchronous
          delivery failures and waits for outgoing replies. Tests cover deferred completion,
          service rejection, sticky transport failure and disposal releasing awaited listener
          replies; runtime tests 39 and runtime typecheck PASS. Paths: `src/runtime.ts`,
          `test/idle.test.ts`; protocol architecture notes.
        - [+] K9.1b2b2b Bounded output writer and stdio adapter (`src/node/{writer,stdio}.ts`),
          explicit Node loader/launcher and actual child-process probe (`verify/stdio.ts`).
          Backpressure, owned bytes, byte/frame queue limits, EOF, stalled/failed/closed sinks,
          cleanup errors and suppressed close events are covered. Fixed real Node stdout
          destruction causing a false exit 0 on malformed input. Runtime teardown now cleans
          every root/listener, rejects reentrant reopening, suppresses late listener callbacks
          and releases failed registration replies. `pnpm check` 816 + 6 skipped, runtime tests
          56, `check:stdio` (real macOS child processes) and diff check PASS. Headless window
          updates fail explicitly; no live-window capability is advertised. Native rendering
          dependencies are declared; no dependency versions changed. Other OS NOT VERIFIED.
      - [+] K9.1b2b3 `FrameSession` and bundle `createSession` drive the actual runtime through
        framed bytes; no decoded-object shortcut in the native probe. Split/coalesced input,
        malformed-frame teardown, final asynchronous replies and forced delivery cancellation
        are covered. `check:bundle --native` and `check:stdio` PASS; `src/session.ts`, bundle
        factory, Node subpath exports, `test/session.test.ts`, protocol notes and macOS CI
        probes updated. Remote CI, QuickJS/Hermes and non-macOS GPU paths NOT VERIFIED.
    - [+] K9.1b2c Run protocol conformance through framed bytes and real GPU-backed headless
      native surfaces, including component events, patches, ref calls, services and cleanup.
      - [+] K9.1b2c1 Independent native test-renderer ownership replaces the TLS singleton
        (`native/src/test_renderer/{state,paint}.rs`, parent methods, NAPI declarations and JS
        wrapper). Explicit dispose/GC release affects only its owner; React test-root unmount
        releases its GPU context. Weak fixture cleanup runs after each engine test, loaded
        lazily so Fast Refresh installs its hook first. Simulators handle owner disposal from
        callbacks. The original second-renderer destruction and post-click flush failures were
        reproduced. Checks: release test-support build, `pnpm engine:js`, `pnpm engine:test`
        (30 + 554, no skipped), strict instances probe typecheck, `check:instances` (real RGBA,
        text, dimensions, hit tests, test clipboards/clocks, callback disposal and reopen),
        `pnpm check` (816 + 6 skipped), new Rust module format and diff check PASS. Initial
        full runs had timing failures; focused probes and the final full run pass without
        changing timeouts, assertions or platform guards. Paths/limits: protocol architecture
        notes, `react/test/setup.ts`, verification script and macOS CI. Other OS and direct GC
        timing NOT VERIFIED. Existing local rust-objcopy/libLLVM and dead-code warnings remain.
      - [+] K9.1b2c2 Run the component/patch/ref/service/failure cases through actual bundle
        bytes and native surfaces. Include cross-realm service DTOs and subscriptions,
        late component callbacks after unmount/root-id reuse, and malformed/failed cleanup.
        - [+] K9.1b2c2a Cross-realm plain records and bytes now survive validation, DTO
          conversion and both codecs (`src/data.ts`, values/validation/codecs). Record clones
          preserve prototype-looking keys safely; intrinsic typed-array branding rejects
          forged tags and wrong views. JSON rejects non-data and projects Buffer/byte tags
          before JSON hooks can run. The actual stdio `clipboard.support` failure was reproduced
          and fixed. Runtime tests 61, `check:stdio`, `pnpm check` (821 + 6 skipped) and diff
          check PASS. QuickJS/Hermes are not verified by Node VM tests.
        - [+] K9.1b2c2b Revoke callbacks after root unmount, node removal and unlisten, even
          when IDs are reused; preserve live subscriptions after rejected patches. Runtime
          callback tests reproduce the old failures. Bundle creation registers capabilities
          from the injected AppHost; all five adapters share `hostCapabilities`. Paths:
          runtime/bundle, app/port, callbacks and capabilities tests, protocol architecture.
          PASS: runtime tests (66), `pnpm --filter @kgx/app build`, runtime `check:bundle`,
          `check:stdio`, `pnpm check` (826 + 6 skipped), diff check. VM registration is tested
          with an injected memory clipboard; real OS clipboard, dynamic permission propagation,
          other platforms and QuickJS/Hermes are NOT VERIFIED by this check.
        - [+] K9.1b2c2c Actual VM bundle bytes now cover simultaneous roots with reused node
          IDs, all patch operations, rollback/sequence reuse, native hit-test events and
          listen/unlisten, successful/denied refs, service DTO/calls/subscriptions/awaited
          replies, real React render-error recovery and unmount/reopen. Malformed input
          releases both native owners despite an injected first-port cleanup failure,
          releases awaited listeners and suppresses late callbacks. Paths: runtime
          `verify/conformance.ts`, scripts/development dependency, protocol docs and macOS CI.
          PASS: `pnpm --filter @kgx/runtime check:conformance`, `pnpm check` (826 + 6 skipped),
          diff check. Services use explicit memory ports, not OS clipboard/launch/quit proof.
      - [+] K9.1b2c3 Full-resolution decoded GPU RGBA proves rejected patches leave the frame
        unchanged, accepted patches change it, and patching/closing a root leaves its sibling
        unchanged. Native clocks are paused; pixel invariants precede sibling pointer input
        so active hover springs are not mistaken for a patch regression. Physical Retina
        readback (800×480) is distinct from logical size (400×240); no downscaled comparison.
        The conformance command above PASS on macOS. Empty retained trees, disposed-GPU access,
        repeated disposal and EOF/failure cleanup are checked. Failure screenshots are retained.
        Windows/Linux/legacy, QuickJS/Hermes, remote CI, physical OS services and all 142 visual
        component states are NOT VERIFIED by this representative protocol probe.
  - [ ] K9.1b3 In process: QuickJS-ng behind `kgx_c` (`kgx_runtime_*`: create, send a frame,
        poll frames, destroy); `host-legacy`'s `@kgx/native` bridge (`kazumigx_bridge.rs`,
        `kazumigx_shim.js`) moved into a crate both use instead of copied; the bundle compiled to
        bytecode; the conformance cases rerun from a C host.
  - [ ] K9.1b4 Roots in windows: each mounted root opens its own window through K9.10, any
        number at once; `unmount` closes it and a window the user closes reports `closed`.
  - [ ] K9.1c Python first: generated builders, a state layer, the sidecar launcher, examples
        (counter, form, table, live chart); pytest plus a real window on macOS.
  - [ ] K9.1d C#, Go, C++ and Rust from the same catalogue, one example each.
  - [ ] K9.1e Hermes behind the same entry points, measured against QuickJS-ng per platform
        (startup, memory, reconcile throughput, size); the sidecar transport; a Static Hermes
        and Porffor spike for hot modules. Results recorded in ADR 0006.
  - [ ] K9.1f Retire `kgx_charts` and its bindings once charts render and export (SVG, PNG,
        PDF) through the runtime; `kgx create --lang` templates.

  - [ ] K9.1g Language guides and runnable examples (owner, 2026-12-12): every supported
        language ships both, including TypeScript/JavaScript, C (the ABI host), C++, Python, C#,
        Go and Rust. Apply the same requirement when Swift, Kotlin, Java or another language is added.
    - [ ] K9.1g1 A guide for each language: prerequisites, install/build, first real window,
          state and events, forms/tables/charts, refs, platform services, multiple windows and
          commands/hotkeys once K9.12 lands, debugging/errors and application packaging.
    - [ ] K9.1g2 Runnable examples for each language using the actual shared runtime and current
          generated API: minimal window, counter, form, table, live chart, services and multiple
          windows. Explain C ABI lifetime/ownership and native-module integration where relevant.
    - [ ] K9.1g3 Keep examples/guides consistent with generated bindings and package versions;
          run language-specific build/test checks and real-window smoke checks on supported hosts.
          Record exact commands and unverified platforms. A language's SDK is not complete while
          its guide or examples are missing, stale, placeholder-only or unverified.

## Phase 10 — A desktop shell and compositor (owner, 2026-12-23)

The owner wants to write a desktop shell with KGX, and a distribution on it later: KGX places the
windows of other programs, runs its own shaders over them, and takes Wayland programs and X11
programs through XWayland. Design: ADR 0010 (proposed). Order against the phases above: the owner's.

- [+] K10.1 Surfaces fit for windows: each surface of a frame at its own place, premultiplied alpha,
  corners (with smoothing), opacity, and a version of the pixels, so that a blur over a window
  is computed again only when the window has changed. The transforms of layers apply to them.
  Checks: pixel tests in `kgx_wgpu` and `kgx`, and the element tests of `kgx_compositor`.
  Not there: the corners and the opacity on macOS and Windows, whose renderers show no foreign
  windows; drawing only the damaged part of a frame.
- [+] K10.2 `kgx_compositor` headless: Smithay, `xdg-shell`, shared-memory and dma-buf buffers, one
  real client on a picture in CI.
  Done: a Wayland socket with `wl_compositor` (subsurfaces, buffer scale, window geometry),
  `wl_shm` (uploads only the damage), `xdg_shell` windows and `linux-dmabuf` (no copy; the crate
  opens the Vulkan device); windows are `PaintSurface`s of a scene; frame callbacks for the
  visible ones; a client that dies takes its windows along. `PaintSurface` has `alpha`, since
  the pixels of clients are premultiplied. New dependencies are MIT or Apache-2.0.
  Checks: `cargo test -p kgx_compositor` in the Linux job: `wayland-client` programs, one of them
  a process that is killed, against pixels of the picture; dma-bufs come from `/dev/udmabuf`.
  One run under the Vulkan validation layer had no errors.
  Not verified: any real GPU, tiled modifiers, buffers of several planes, waiting for the
  fence of a client's GPU, `linux-dmabuf` feedback (the software driver has only linear buffers
  and no DRM node).
  Not there: buffer transforms, YUV and 10-bit formats, planes in several dma-bufs. The crate
  is driven by its own `Compositor`, not by a `kgx::Platform` yet.
- [+] K10.3 Nested in a window: keyboard, pointer, focus, popups, moving and resizing windows.
  Done: keyboard, pointer, wheel and touch for clients; focus; `wl_output` with a whole scale;
  popups that keep to the screen, take the input and close; dragging and resizing that a client
  asks for; maximize, fullscreen, minimize, close; `xdg-decoration`; cursors by name; clipboard,
  primary selection and dragged data; cursors and dragged pictures that a client draws; fingers
  on the element; screens of any scale (`wp_fractional_scale_v1`) and buffers that a client cuts
  or enlarges (`wp_viewporter`); dma-bufs in windows of KGX, whose device on Linux now has what
  their import needs. `client_window` is an element of KGX: a shell puts frames
  around it, shaders and panels over it, corners, shadows, opacity and transforms on it, and it
  hands on what its KGX window hears, in the coordinates of the client. `Compositor::run` answers
  the clients in the loop of the app. The example `nested` is a small desktop in a window:
  `cargo run -p kgx_compositor --example nested -- foot`.
  Checks: `cargo test -p kgx_compositor` in the Linux job: injected input against clients that
  report what they heard; pictures of KGX elements around and over windows; `weston-terminal`
  (libwayland), `gtk4-widget-factory` and `qt6ct` open, take input, draw and close. The example
  ran on Xvfb with those programs. A run under the Vulkan validation layer had no errors.
  Not verified: the example on a desktop with a GPU; fingers of a real screen (`kgx_linux` does
  not hear them from its own compositor yet, so the tests make them up).
  Not there: popups that follow a rotated or scaled window; text input for input methods. Keys
  are found by their name in the layout. Giving a dma-buf back waits for the GPU on the thread
  of the shell.
- [~] K10.4 `@kgx/compositor` and `<ClientWindow>`; the shell template with panel and overview.
  Done: the package with a stand-in for other systems (`@kgx/spaces/fake`), tested on a fake
  renderer; the bridge in `crates/engine/packages/native/src/desktop` behind the Cargo feature
  `compositor`: state, commands, shortcuts of the shell and the element `client-window`.
  NOT VERIFIED: the bridge has not been compiled, neither for Linux nor elsewhere, and `index.d.ts`
  of `@kgx/native` is not generated again. Open: the template.
- [ ] K10.5 Session on real hardware: KMS, libinput, libseat, several screens, scale, direct
      scanout, hardware pointer, explicit sync. Needs a Linux machine of the owner.
- [~] K10.6 XWayland: windows, clipboard, drag and drop, scale.
  Done: `Compositor::start_xwayland`; windows of X11 are the same `client_window`, told apart by
  `WindowInfo::kind`; menus and tooltips at their place, focus, input, sizes, states and closing;
  clipboard and primary selection in both directions, only for the side with the keyboard;
  XWayland ends with its last program and starts again under the same number; data dragged
  between X11 and Wayland both ways (Xdnd 5); every pixel of a screen with a scale above 1, for
  programs that heed `Xft/DPI` or `Gdk/WindowScalingFactor` (XSETTINGS).
  Checks: a client on `x11rb` and `xclip` in `cargo test -p kgx_compositor`.
  Not verified: drags of GTK, Qt or browsers on X11; the tests speak Xdnd themselves.
  Open: starting only when the first program connects; data dropped on X11 that is larger than
  one request (refused); drags of X11 begun with a finger. Programs of X11 that know no scale are
  small on a fine screen. While X11 windows lie over each other, the X server decides which one a
  drag of X11 is over, by its own order.
- [ ] K10.7 The shell's JavaScript may crash: windows stay, the shell starts again.
- [~] K10.8 Lock screen, portal backend, capture with consent, refusals for sandboxed programs.
  - [~] K10.8a Shared lock controller, Studio first visit, authentication, lock UI and settings.
  - [+] K10.8a.1 Shared lock status, palette, profile and avatar editing.
    Avatar with only the glass rim, clock glass drawn on one canvas (`lock/{avatar,clock,glyphs,profile}`),
    menus close when the screen locks (`ui/kit/popup/shield`). Checks: `test/lock`, both renderers in the Studio.
  - [+] K10.8a.2 System date, timezone, regional formats, units and localized settings.
    One store (`locale/`) for clocks, dates, numbers and units, also in Weather, Calendar, Notes and widgets;
    program menus in Russian (`locale/menus.ts`). Checks: `test/lock/locale`, `test/weather`, region CA and Russian
    in the Studio. Russian also in Weather, Clock, widgets, Control Centre, screenshots, Shortcuts and Privacy.
    Left in English: the contents of Notes, Calendar, Photos, Files, Editor, Viewer, Fonts, Terminal, Calculator and
    the developer test bench of Privacy; names of emoji.
  - [+] K10.8a.4 One press has one owner: a slider, field or button in a container keeps its drag, and nothing
    behind a dialog hears a press on it (`@kgx/host` `pointer-presses`, both renderers, `mouseDown` of the engine's
    input). Checks: `drag-owner` tests of the DOM and native renderers, sliders in the Control Centre and in a dialog
    in the Studio on the WASM engine. Dragging by touch on a device NOT VERIFIED.
  - [+] K10.8a.5 Avatars: a plain translucent ground until a colour is chosen, large emoji pictures from the vector
    sources (`tooling/fonts/build-emoji-art.ts`), of white glass on a colour and dark glass on a bright one.
    Checks: `test/lock/avatar`, Studio `emoji-art`, by eye in the Studio. On a Linux session NOT VERIFIED.
  - [+] K10.8a.6 Programs in bundles start again and find the wallpapers, fonts and emoji of the system: the host tells
    them where it lies (`YUZU_SYSTEM`, `src/host/load.ts`), as a bundle has no `import.meta.url`. Checks:
    `apps/yuzuos/test/{bundles,programs,portal}`. With the sandbox of `bwrap` NOT VERIFIED.
  - [~] K10.8a.3 Settings navigation, device panes and comparison on the Mac.
    Compared: General, Date & Time, Language & Region, Lock Screen, Wallpaper, Users & Groups. Left: Touch ID & Face,
    Keyboard, Sound, Displays.
  - [~] K10.8b Native session-lock surfaces, logind coordination and isolated PAM authentication.
  - [~] K10.8c Biometric enrollment, cancellation, hardware integration and presentation attack tests.
- [ ] K10.9 Distribution: base, login screen, services, settings, installer, updates.
- [+] K10.10 Icons of applications: `@kgx/icons`, the engine of Haus with its C++ worker and cache, a
  thread for machines without the worker, SVG through Skia, and `createAppIcons` for shells.
  Checks: planes of nine drawn sources equal those of Haus byte for byte, for both engines
  (`test/haus.test.ts`); cache, thread and API tests. Of the two engines of the owner (Haus and
  the GNOME project) this is the newer one; the GNOME one is not taken over.
  Limits: the two engines differ from each other as they do in Haus; one table of noise needs the
  owner's decision before publishing (`THIRD_PARTY_NOTICES.md` of the package). The worker is not
  built by CI and was compared on arm64 only.
- [~] K10.10c App switching, direct manipulation of overview, launchpad and spaces, window placement.
- [~] K10.10a Prefer available third-party Clear and Tinted icons in the local YuzuOS cache, skip system apps.
- [~] K10.10b Match the GNOME reference for Liquid Glass in KGX without changing Acrylic.
- [+] K10.11 Parts of a shell: `@kgx/shell` with dock, menu bar and panels, Launchpad, switcher,
  notifications, level displays and window frames, all from glass, rims and icons of KGX. The icon
  packs got `wifi`, `wifi-medium`, `wifi-low`, `wifi-off`, `bluetooth`, `volume-1` and `sliders`;
  the battery is the one of Haus. The DOM renderer reports hover moves to boxes, as the engine
  does, and its caret follows a field that opens with an animation.
  Checks: component tests in `packages/components/shell/test`, stories in the Studio.
  Limits: seen in a browser only, not drawn by the engine; packs without one of the new icons
  (the extended ones, filled Tabler, Bluetooth in Heroicons) show Lucide's.
- [~] K10.12 The base of YuzuOS: `apps/yuzuos` on `@kgx/compositor`, with ports for the services.
  Done: `@kgx/spaces` (windows, desktops, snapping, tiling, full screen, screens), `@kgx/desktop`
  (the shell over ports, with mocks) and its Desktop in the Studio; glass, vibrancy and the tint of
  the wallpaper under windows. `docs/architecture/desktop.md` has the behaviour and its tests.
  `apps/yuzuos` has the ports of a Linux system (desktop entries, icon themes, NetworkManager,
  BlueZ, UPower, logind, notifications, sound) and its programs as processes of their own.
  Open: a run on a real Linux desktop and GPU, a lock screen, passwords of Wi-Fi, input layouts,
  programs that draw their own title bar.
- [+] K10.12a Reduce repeated work when moving and focusing windows. In `packages/components/desktop`,
  `src/core/{calm,shell}.ts` separates live movement from resting state, `src/view/context.ts`
  indexes clients, and `src/view/{desktop,window}.tsx` updates stacking without rebuilding
  unchanged frames. `packages/renderers/dom/src/dom-helpers.ts` measures pointer bounds on first read.
  Checked with `desktop/test/stack.test.tsx`, `dom/test/rerender.test.tsx` and a browser run with
  one and eight windows. The eight-window DOM drag needed zero bounds reads across 540 moves.
  WASM frame intervals varied, with some slower runs. Wayland and pixel parity remain unverified.
- [+] K10.12b Reposition the dock once per spring tick. `shell/src/dock/motion.ts` uses the shared
  callback from `ui/src/primitives/kit/index.ts`. `shell/test/logic.test.ts` covers 16 moving
  tiles, reduced motion and cleanup. Native host timing remains unverified.
- [+] K10.12c Hint that the browser can composite the second hand of a small clock separately
  in `shell/src/clock/hands.tsx`. Checked with `shell/test/clock.test.tsx` and repeated DOM
  drags at 1280×720 @2x. The eight-window scene retained all 34 backdrop filters.
- [+] K10.12d Profile eight overlapping windows at 1280×720 @2x in Studio. After warmup,
  six 60-frame Photos drags in alternating build order averaged 30.2 ms before and 24.0 ms
  after K10.12e–f on WASM/WebGPU. Three DOM runs averaged 34.1 ms with 34 backdrop filters.
  These are browser animation frame intervals. Stable 60 Hz and Wayland remain unverified.
- [+] K10.12e In `kgx_wgpu/src/wgpu_renderer.rs` and `wgpu_renderer/layers.rs`, draw disjoint
  leaf sources together at full resolution, then composite them in order. The eight-window
  drag used 45 layer passes instead of 120. WebGPU and WebGL2 pixels matched at two positions
  after warmup. One early WebGL2 run differed around the dock and did not reproduce.
- [+] K10.12f In the same renderer, reuse atlas bindings per frame and upload grouped masks
  together. WebGPU averaged 123 bind groups and 48 writes per drag frame, down from 318 and 87. Twelve `kgx_wgpu` CPU tests passed. Eleven native GPU tests could not acquire an adapter.
- [+] K10.12g In `shell/src/dock/` and `shell/src/parts.tsx`, draw ordinary glass plates
  before the artwork and subscribe only the caption to hover. The 13-icon WebGPU sweep
  went from 854 Gaussian pairs to 122 in 61 frames. DOM retained individual CSS filters
  and went from 294 tile renders to zero in 60 moves. All 84 shell tests passed. The DOM
  sweep with eight windows timed out.
- [+] K10.12h In `kgx_wgpu/src/wgpu_renderer.rs` and `wgpu_renderer/backdrops.rs`, admit
  repeated keys and reserve hits before allocating textures. With eight windows, WebGPU
  stores fell from 408–416 to 1–4 per 19 frames. Synthetic dock sweeps averaged 46–47 ms
  per frame (16.67 ms without windows). Moving Photos changed about 90k pixels in the
  dock region. Differences between builds were within repeat-run variation. Fourteen
  CPU tests passed. Native GPU execution and sustained 60 Hz with windows remain open.
- [+] K10.12i In `engine/packages/native/src/compositor.rs` and `renderers/native/src/`
  (`glass-rim.tsx`, `progressive-blur.tsx`), keep time fixed for static glass and follow
  the clock for animated shaders. Eight Rust tests including `style/cache.rs` and 38
  focused Vitest tests including `glass-rim.test.ts` passed. The wider native suite hit
  11 Swift worker crashes on macOS. Moving Photos updated over 90k pixels in the dock.
- [+] K10.12j In `kgx_wgpu/src/wgpu_renderer.rs`, `wgpu_renderer/{backdrops,layers}.rs`
  and `layers/packing.rs`, group overlapping sources on two scratch targets, avoid
  empty layer reads and clears, and track nested blur inputs with local UV bounds.
  Eighteen CPU tests passed. Four 2560×1440 scenes matched the previous build pixel
  for pixel on both WebGPU and WebGL2. In a 19-frame WebGPU dock sweep over eight
  windows, layer passes fell from 912 to 399 and composites from 912 to 532. One paired
  run averaged 90.3 ms before and 68.1 ms after. Load varied considerably. Without
  windows both 60-move sweeps averaged 16.66 ms. Sustained 60 Hz over windows, native
  GPU execution and Wayland remain unverified.
- [~] K10.12k Skip invisible shadow interiors in WGPU, preserve inset and rounded edges,
  and compare pixel output and dock sweeps over eight windows.
- [+] K10.12l Limit repeated work across stacked window glass while preserving changing
  backgrounds, layered transforms, live surfaces and animated effects.
  Compare a retained stack of lower windows with full redraws on Linux and in Studio WASM.
  Check wallpaper-based inactive Vibrancy against live glass on focus changes.
  Keep the Dock caption attached to the bouncing tile throughout magnification and launch.
  Checked kgx_wgpu tests and Iris Plus stack timings, Studio WebGPU and WebGL2, desktop/view and shell/dock.
  Sustained frame rate on a thermally throttled laptop is still variable.
- [~] K10.12m Keep window materials and paint stable while dragging and reduce working memory.
  Desktop view/window and occlusion retain same-size blur regions during drag and respect shaped windows.
  Stack tests cover focus, missing regions and release. Intermittent native flicker still needs a reproduction.
  Services/apple and photos compare a recent snapshot before loading the full library in the background.
  Tested against 41,023 records and a changed Hidden item. Retest overnight memory growth on the laptop.
- [~] K10.13 Regions for effects: `ext-background-effect-v1` and `org_kde_kwin_blur` in
  `kgx_compositor`; the shell draws Liquid Glass there.
- [+] K10.14 Notes: a program for notes in `@kgx/desktop`, for a page and for Linux, with one caret, one
  accent and one colour on the accent for every program of the shell. What it does and what is left
  out is in `docs/architecture/notes.md`.
  Checks: `packages/components/desktop/test/notes`, `apps/yuzuos/test/notes.test.ts`, and a walk
  in a browser over the DOM and the engine.
  Limits: not run on a real Linux desktop; files in a locked note are not encrypted.

## Phase 11 — Applications of YuzuOS (owner, 2026-12-24)

The design is ADR 0011, which the owner accepted on 2026-12-24.

- [+] K11.1 `YuzuHost` with conformance tests, a memory and a page adapter, and the virtual disk.
  `packages/yuzu/host`; Files of `desktop.html` runs on it (`apps/studio/src/{files,system}.ts`). The suite
  passes in memory (vitest) and over IndexedDB (by hand, in Chrome). Two tabs at once are not merged:
  the last one to write wins.
- [~] K11.2 Bundles and their build, the runner `yuzu-host`, IPC with the shell, a process per program.
  Done: `packages/yuzu/registry` (manifests, bundles), `packages/yuzu/host/src/link` (the socket),
  `apps/yuzuos/{build,programs,src/host}`; all eight programs are bundles, Files and Terminal with many
  windows in one process, and the old command with its desktop entries is gone. Tests start real processes
  with windows that are not on a screen (`apps/yuzuos/test/bundles.test.ts`). A bundle can bring runtime and
  engine (`build:whole`), and then runs without YuzuOS too (`src/host/alone.ts`, `test/alone.test.ts`; Notes
  was tried by hand with a window that is not shown). Open: a self-contained build made on Linux, menus and
  their keys on a desktop that has no place for them, a run on a real Linux desktop.
- [+] K11.3 The registry of applications: four sources, watching, installing and removing.
  `packages/yuzu/registry/src/local`: bundles of the system, `~/Applications` with bundles and AppImages, desktop
  entries, Flatpak. The shell and Files each follow the disk. Installing goes by a copy on `Applications` or from an
  archive, one rename at the end; a program from elsewhere asks before its first start, and anew when it is another.
  Packages: `apps/yuzuos/src/services/packages.ts` (`flatpak`, PackageKit with a trial before).
  Checks: `packages/yuzu/registry/test/registry.test.ts` (hostile archives, a real AppImage made by `mksquashfs`),
  `apps/yuzuos/test/{apps,packages}.test.ts`, `packages/yuzu/files`.
  Limits: Flatpak and PackageKit are stand-ins in the tests; the session has no polkit agent yet, so PackageKit can
  refuse where it needs a password; without `unsquashfs` an AppImage has only the name of its file.
- [+] K11.4 `@kgx/yuzu-data`: SQLite with migrations; Notes on it, with today's file moved over.
  `packages/yuzu/data`: Drizzle over `node:sqlite` in a thread, a copy before each migration, a newer database is
  only read, attachments by their hash, an index of words. `openKeptNotes` saves only what is another.
  Checks: `packages/yuzu/data/test` (one set of rules for SQLite and the page, a full disk, a broken file of before,
  words of a locked note are nowhere in the closed database).
  Limits: until the database is closed its journal can still hold the words of a note that was locked just now;
  Notes itself was not started with a window on this machine.
- [+] K11.5 Calendar on data, with `RRULE` and `.ics`. Rules, zones, single times that are another,
  files in and out, search, undo; `programs/calendar`, `@kgx/yuzu-data` (`src/calendar`), the bundle
  `apps/yuzuos/programs/calendar`. The shell rings the alarms from the database
  (`apps/yuzuos/src/services/alarms.ts`), so they ring while the program is closed. Tests over SQLite
  and the page; by eye in the studio (WASM and DOM). Not run on a real Linux desktop. Alarms that
  were due while the shell itself did not run are not told later.
- [+] K11.6 Files: operations with conflicts, trash with return, tags, tabs, info, `FileChooser`.
  `FileChooser` is a component of the kit, and the dialog of every program: Files answers for
  `org.freedesktop.impl.portal.FileChooser` (`services/portal.ts`), and `@kgx/platform-desktop` asks the
  portal first when it saves on Linux. The portal was tried only with a stand-in for the bus.
  There: all else; disks by UDisks2, servers by `gio`, settings. Tests use a
  fake bus and a fake `gio`; not tried on a real Linux system. Tags are in a book of ours, not in
  the files (`user.xdg.tags`): the runtime has no call for that. Also groups, the size of icons, the space
  that is left, and folders of the person at the side. A copy that takes long shows how far it is, can be
  stopped so that nothing is changed (`host/src/local/copy.ts`), and goes on when its window is closed. The info
  of an entry shows who may use it, and its owner can change that, for a folder with all inside
  (`host/src/local/access.ts`; other owners and access lists are not there). A folder that is let go on the
  title at the side stays there.
- [+] K11.7 `Applications` in Files, preview by Space, opening with another program.
  The preview (`desktop/src/media`) shows pictures, video, sound, PDFs, documents and code. Choices are in `mimeapps.list`, as all desktops have them.
  Also tabs, archives (zip and tar, both without a program of the system; hard links are refused), disks
  with a password through UDisks2, a question before a server that nobody knows, and counts below.
  Programs for another system are shown pale and apart, and the shell says why they do not start
  (`registry/src/local/stranger.ts`); the contents of a bundle can be shown, and its path copied.
  `Show in Folder` of other programs comes over `org.freedesktop.FileManager1` (`services/reveal.ts`).
  Checks: `packages/yuzu/host/test/archive.test.ts`, `packages/yuzu/files`, `desktop/test/files.test.tsx`,
  `apps/yuzuos/test/computer.test.ts` (UDisks2 and `gio` are stand-ins there, not the real ones).
- [+] K11.8 Launchpad on the registry, with a saved arrangement and removal: icons shake after one is held
  and show a sign on what may go, a menu on every program (open, keep in the dock, remove), Delete for
  the chosen one, and folders named after the categories of what is in them. The order is a wish of the
  person, so it is kept with the others; what is gone leaves it, and what is new comes last.
  Checks: `packages/components/shell/test/launchpad.test.tsx`, `desktop/test/walk.test.tsx`, pictures in the
  DOM and in WASM. Limits: removal of a real bundle by eye on Linux is not tried.
- [+] K11.9 Search: index, ranking by habit, instant answers, actions and preview
  (`packages/yuzu/search`, `apps/yuzuos/src/services/search.ts`, `docs/architecture/search.md`). Not there:
  dragging a hit out of the list. A picture of the screen is a command only in the page of the engine:
  on Linux the engine cannot read its picture back yet (`render_to_image`). `bin/yuzuos` starts the shell
  again after `Restart Shell`. Not tried on real Linux.
- [+] K11.9a Skip tagged cache trees during background indexing after login.
  Checked yuzu/search/src/index/data.ts with tagged Cargo directories and a fresh laptop login.
- [+] K11.10 Search: creating things, providers of bundles (`search` in `Yuzu.toml`), rates and an assistant
  that are off until they are set up. The assistant is tested with a server of the tests, not a model.
- [~] K11.11 The editor of text, and the ways between all programs.
  The editor (`desktop/src/programs/editor`) reads and writes text, Markdown, RTF, `.docx` and `.odt`, and
  reads `.doc`. Not there: printing on Linux, pictures inside documents, documents with a password.
  Ways: `yuzu:` links, the dialogs for files, dark and accent for other programs by the portal
  (`org.freedesktop.impl.portal.Settings`), the screen of the session for services of the bus, recent
  files in the `recently-used.xbel` of the desktop, folders that open under a drag, and files let go on
  the icon of a program in the dock. The last works where Files and the shell are one page: the compositor
  does not tell the shell yet what is dragged between processes.
  Checks: `apps/yuzuos/test/portal.test.ts`, `platform/desktop/test/portal.test.ts`, parity of `FileChooser`.
- [+] K11.12 Terminal: `@kgx/console` (the state is `@xterm/headless`, drawn with elements of KGX, so it is
  the same in the DOM, the engine and WASM) and the program in `desktop/src/programs/terminal` with
  tabs, search, colours and settings. Behind it `apps/yuzuos/src/services/terminal.ts` opens a real
  pseudoterminal; a page has a shell of its own in `desktop/src/mocks/shell`.
  Checks: `packages/components/console`, `desktop/test/terminal.test.tsx`, `apps/yuzuos/test/terminal.test.ts`
  (a real `sh`: Ctrl+C, Ctrl+Z, sizes, SIGHUP), `vim`, `less` and `top` by hand without a window.
  Limits: tried on the machine it was written on, not on Linux, and the program never had a real window. No pictures in
  the terminal (sixel), no links by OSC 8, no blinking letters. Signs that the font of the engine in
  a page does not have are boxes.
- [+] K11.15 Viewer: photos with adjustments, video, and PDFs, which it searches, marks, reorders and saves
  as real files (`desktop/src/programs/viewer`; `pdfjs-dist` reads and draws). Outside a browser it draws on
  the canvas of `apps/yuzuos/src/host/canvas.ts`; a host built with `build:whole` drew a page of a PDF.
  Checks: `desktop/test/viewer`, by eye in the DOM and in WASM.
  Limits: a PDF with a password is read but not changed; "Cover" hides text and does not remove it; a photo is
  encoded anew when it is saved and keeps EXIF only as JPEG; unsaved work goes to an "(edited)" copy when
  the system ends the program. Never had a real window on Linux.
- [+] K11.16 Weather: forecasts of Open-Meteo, the map, the hours of a chosen day, menus. Without a network it
  shows the last forecast, moved to this hour, and says when it was read. The land around is asked for only
  for the place that is looked at. A window behind another one draws half as often.
  Checks: `desktop/test/{weather,forecast}.test.tsx`, by eye in the DOM and in WASM.
  Limits: a place without any forecast yet shows an example, and says so. The service refuses too many
  requests of one address (429); then the last forecast stays.
- [+] K11.17 Named colours lean to the wallpaper of the desktop in front, with a switch in the settings: the
  accents, the tags, the calendars, the keys of the Calculator, the buttons of windows. These have no colours of
  their own, `paintLight` makes the glass, flat and aqua looks. They are as far from the side as from the top.
  Checks: `mizu/test/tint`, `ui/test/design/lights`, `ir/test/lch`, by eye in the DOM and in WASM.
- [+] K11.18 The Calculator: sums with brackets, functions, bits of 64, numbers one above the other, units and
  money, a history by days, and lines of formulas with flat graphs, graphs in space, unknowns and sliders. The
  model and the formulas have no view, and the graphs are drawn by the primitives and the canvas of KGX.
  Money needs a source from the host. The window grows with the mode only where the host can (`resize`).
  Checks: `desktop/test/calculator`, `yuzuos/test/bundles`, by eye in the DOM and in WASM.
- [+] K11.20 The three renderers draw the same again. Dialogs keep to a phone, a named font has those of the
  theme behind it, drawings take the letters around them (also in WASM, where SVG had no fonts), italics
  are slanted in the DOM, lines have fractions, words in a row do not drift in the engine, and it breaks
  lines at the pairs of a browser. The page of the comparison has one set of emoji and a fade for lists.
  Checks: `pnpm parity`, `pnpm parity --conditions`, tests of the renderers and of the engine (460 of 461:
  `turning_back_at_the_end_before_a_paint_stops_following` failed before too, since lists have a spring at
  their end and the first turn back only lets go of it).
- [+] K11.21 Window tiling: every way of it tried by hand in the engine (sides, corners, the menu bar, Option,
  the menu of the green button, keys, several windows, the common side, the size before), with switches for
  the sides, the menu bar and the key. The menu stays while the pointer goes to it, since the engine now
  tells what is left before what is entered; it has dense glass and the language of the person. Ctrl-Alt
  and the arrows arrange windows, as Super and the arrows do on a Ctrl keyboard. Limits: a window that
  cannot be as small as its quarter lies over its neighbour; Option takes effect at the next move.
- [+] K11.22 Activity Monitor (`desktop/src/programs/monitor`, `@kgx/yuzu-monitor`, `apps/yuzuos/programs/monitor`):
  processes, memory, energy, disk and network, an inspector, samples, histories, a widget and a live icon.
  On Linux from `/proc` and `/sys` in a thread; on a page only what the page can measure of itself, with
  nothing made up (`docs/architecture/monitor.md`, which has the limits). Checks: `desktop/test/monitor`,
  `yuzu/monitor/test` with a system of files, and by hand in the engine. Not tried on a real Linux desktop.
- [~] K11.23 System features that the settings lack, none of them a switch without an effect.
  Done: Night Shift with a schedule, colour filters, inversion and dimming of the whole screen (`system/sight.ts`,
  `settings/sight.tsx`), hot corners with a key, the press on the wallpaper, programs at login (`system/desk.ts`,
  `settings/desk.tsx`), the battery and the brightness of a page (`mocks/battery.ts`, `mocks/colors.ts`), the
  history buttons of Files in the settings. Switches that nothing read are gone (VPN, Sharing, Software Update,
  Mouse, Trackpad and others). Checks: `desktop/test/system`, and by hand in the engine. Limits: the colours of
  the screen need `DisplayPort.setColors`, which the Linux session does not have yet; a browser without
  `getBattery` shows no battery. The Dock also stands at the left and the right (`shell/src/dock`,
  `system/edge.ts`), and windows step out from under it. Next: sounds, Focus schedules, Screen Time, clipboard
  history, text replacements, Stage Manager.
- [~] K11.24 Languages. Done: the Englishes of America, Britain and Canada; over a thousand languages and
  country variants of CLDR, and those of the first peoples of America, under their own names
  (`desktop/src/locale/languages`), with a search in Settings; 24 packs of words (`locale/packs`) that load by
  themselves and give way to the next language of the person. English, Russian and twelve more (`WHOLE`
  in `words.ts`: Ukrainian, German, Spanish, French, Italian, Polish, both Portugueses, Japanese, Korean and
  both Chineses) have words for the shell, Settings and the programs. Components of `@kgx/ui` and
  `@kgx/shell` say their own texts through `UiLanguageProvider`, which the desktop fills from its
  dictionary, so other applications can do the same. Twelve (Navajo, Cherokee, Inuktitut, Cree, Ojibwe
  and others) are drafts that no speaker has read, and say so. Fonts of 25 more scripts are bundled
  (`tooling/fonts/catalog.json`), Cherokee, Canadian syllabics and Osage among them. Checked by
  `test/locale` and in the studio. No native speaker has read any of the words. English on purpose: names
  of clock dials, sounds and wallpapers, documents that serve as samples, and the bench of privacy.
  Next: the words of casting, Audio & MIDI Setup and the parts of the shell that change with them,
  Spanish of Latin America, review by speakers.
- [~] K11.25 Several displays: the Dock comes to the display where the pointer pushes at its edge, and a
  Displays page to place them, choose the main one, mirror, scale and turn them.
  Done: the Dock and Launchpad go to the called display, or to the outer one at a side; the Displays
  page places them by a drag or the keys and chooses the main one, and the studio with `?screens=2`
  really stands so. YuzuOS has several outputs in its compositor, and on Sway its window lies over all
  displays, which the page moves, scales, turns and gives a resolution. Checked with stand-ins and with
  headless displays in CI, never with real ones. Open: mirroring, which Sway does not have, a question
  whether to keep a resolution, and displays without a host (DRM/KMS).
- [+] K11.26 The whole Wi-Fi page: details of a network, forgetting and joining by itself, passwords,
  other networks by name, asking to join, private addresses, by NetworkManager. A cable has its own
  sign in the menu bar, whose menu stays the one of Wi-Fi, and its details on the Network page.
  Checked by `test/system/wifi`, `apps/yuzuos/test/network` over a fake bus, and in the studio
  (`?cable=1`). Not checked with a real NetworkManager. Left out: an administrator for changes, which
  no host can ask for, and enterprise networks, which need more than a password.
- [~] K11.27 The whole Bluetooth page: finding and pairing, charge of each part, AirPods with all of
  their settings, controllers of games, noise control of other makers, and models of devices from
  a table that is signed or built in and never asked for by the address of a device.
  Done: the page, finding, pairing with its questions, charge by BlueZ and the kernel, and a table
  that is built in; AirPods by their own language (noise control, awareness, tones, charge of each
  part, a pause while one is out of the ear) and the first language of Sony, over lines of
  `apps/yuzuos/radio` that the shell owns and Settings borrows. Checked over a fake bus and with
  packets from public notes, not with a real radio or device. Next: the second language of Sony, Bose
  and Galaxy Buds, what a press on AirPods starts, and `radio` in the image of the system.
- [~] K11.28 Discover, classify and merge AirPlay, RAOP and Cast services. Prefer AirPlay per
  capability. Share screen, sound and media sessions across the bar, Control Center and Settings.
- [~] K11.29 Linux sender and receiver services, virtual displays, PipeWire routing and native MIDI.
- [~] K11.30 Audio & MIDI Setup, shared composite outputs, per-app routing, DSP and acoustic alignment.
- [~] K11.31 Room Studio, spatial editing and Haus interoperability.
- [~] K11.32 MIDI Studio, buses, monitor, clock and hardware adapters.
- [+] K11.33 Viewer as a full program for pictures and documents. Done: Quick View of programs with
  their version, and ICNS, ICO, TIFF, BMP, GIF and others everywhere pictures are shown; a strip of
  markup with selections (rectangle, ellipse, lasso, smart lasso, by colour), sketches, bubbles,
  loupes, fills and fonts; a panel for colours, a sheet for the size, and export to PNG, JPEG, WebP
  and PDF with a password (AES-256), which Viewer also asks for and keeps when it saves. The inspector
  tells of the file, the camera, its keywords, annotations and protection. Documents open in tabs;
  the sidebar has the pages, which are put in order by hand, the contents, the annotations and what
  was found; pages come from other files. The words of a PDF are chosen, copied, highlighted,
  underlined and struck through, with notes that other programs list too; its forms are filled in and
  saved; signatures are drawn or seen by the camera, and stay for the next time. Checked by
  `test/viewer`, by another reader of PDF, and in the studio with both renderers. All the pictures of
  a file that has several (sizes of an icon, pages of a scan) are in the sidebar.
- [+] K11.34 Photos: days, memories, trips, people, duplicates, hidden and deleted ones, albums with
      rules, and an editor that keeps the original. `programs/photos` has the library (`library`), its
      places (`collections`), the editor (`edit`) and the storage of a page and of Linux; what changes
      the pixels is shared with the viewer (`programs/viewer/{grade,select,markup,stage}`). A program
      of the web desktop that fails to draw now keeps the error in its window (`programs/broken`).
      Checked: `test/photos`, `test/viewer`, `test/locale`, `test/broken`, and the editor in the studio
      with both renderers. Not verified: a trip and a map with photos that carry places, and dragging
      into albums, only in tests or not at all; people are named by hand, nothing recognises faces; the
      programs on a real Linux session.
- [+] K11.35 Mail, Reminders and Voice Memos, in the browser and as programs of the system. Mail speaks
      IMAP, SMTP and JMAP (`apps/yuzuos/src/services/mail`), keeps letters in SQLite and passwords in
      the keyring; Settings → Internet Accounts shows its accounts. Checked with servers in the
      process of the tests, not with a real account. Not there: OAuth (Gmail and Outlook.com need a
      password for programs, or do not let anyone in), more than the newest 1000 letters of a mailbox,
      own drafts on the server, printing. Not tried on real hardware: the microphone, PipeWire.
- [+] K11.36 Stocks with a widget, Stickies and Shortcuts. Stocks: coins and currencies at real prices
      without a key, shares made up and marked so until the person gives a key of Twelve Data (not
      tried with a real one). Stickies: each note is a window that stays in front and rolls up.
      Shortcuts: a library, an editor, automations and a gallery; the menu bar, the search, the Dock,
      keys and Quick Actions of Files run them (`packages/components/desktop/src/programs/shortcuts`,
      `apps/yuzuos/src/services/shortcuts`). They have the kinds of steps and the states of runs of
      the automations of Haus, whose scenes and devices they reach through the Hub over HTTP. Checked
      on the page and with tests. Not tried: a real Linux desktop (speech, clipboard, dialogs) and a
      real Hub. Scripts in JavaScript need Node on the computer there.
- [+] K11.37 Disk Utility over one storage service shared with Settings, Print Center with the sheet of
      the system, Console and System Information.
      Paths: `packages/components/desktop/src/{core/{storage,printing}.ts,core/log,programs/{disk,print,console,sysinfo}}`,
      `apps/yuzuos/{programs/{disk,print,console,sysinfo},src/services/{storage,printing,logs,sysinfo}}`.
      Checks: PASS `vitest run test/{sysinfo,locale,console}` in desktop (53, in the tree of the commit) and
      `test/sysinfo` in yuzuos (15), earlier ones of the parts; seen in the studio with DOM and WASM.
      Limits: UDisks2, CUPS, journald and the tools the report asks were not tried on a real Linux; there
      is no Polkit agent, so changes that need a password are refused; the printers of a page are virtual.
- [+] K11.38 ColorSync Utility, Digital Colour Meter, Magnifier and VoiceOver Utility.
      Done of it: ColorSync Utility with own ICC profiles, First Aid, the body of colours, devices of colord,
      filters (also in Viewer's export and the print sheet) and the calculator.
      Digital Color Meter: live pixels of a page through `ScreenPort`, its menus and locks; on Linux by `grim` and the
      portal's `PickColor` (untested on hardware; the place is moved by keys, no program knows the pointer there).
      Magnifier: cameras, desk view and the screen through `core/optics`, filters, snapshots that are compared and
      marked up, and a Reader with recognition of printed Latin and Cyrillic text of our own (`core/reading`, 97 % on
      clean lines of eight faces) that speaks through `SpeechPort`; on Linux by ffmpeg and Speech Dispatcher
      (untested on hardware). Seen with DOM and WASM and a camera made of a canvas.
      VoiceOver: an engine for the whole desktop (`src/voiceover`) that reads what each host tells of its elements
      (`AccessTree` in `@kgx/host`), speaks, plays cues at the place of a thing, moves by VO keys, Quick Nav, a
      trackpad and a rotor, and shows its cursor, the caption and braille panels and the curtain; the utility with
      its ten pages and activities; two actions of Shortcuts. On Linux other programs are read by AT-SPI
      (`services/access`). Seen with DOM and WASM. Limits: a page gets ⌥F5, for macOS keeps ⌘F5; braille is letter by
      letter and only on the screen, displays for the fingers are not supported yet; AT-SPI, `pw-play` and
      Speech Dispatcher are tested against stand-ins, not on hardware. Checks: `test/voiceover`, `test/keys/lost`,
      `apps/yuzuos/test/access`, `renderers/{dom,native}/test/access*`, `react/src/__tests__/access`,
      architecture, oxlint, tsc.
- [+] K11.39 Apps: the programs under a field for the search, as in macOS 26 and later, in place of the full screen,
      which stays as a choice in Settings; opened and led back by the same gesture; the icon goes with the choice.
- [+] K11.40 A voice of the system on Linux: Supertonic 3 in a process of its own, got by the person from
      VoiceOver Utility, which has the look of a settings window and a field to try the voice. No Chinese yet.
- [~] K11.41 The shell on a bare screen: only what changed is drawn, endless motions have a step, what is not
      displayed is not built, files are dragged between programs, the screen is cast live. A part that fails goes
      away alone, a shell that fails shows a way out, and one that falls is started again. The shell,
      its pictures and the input go before all else, and pictures of windows are smooth. Open: frames without
      a change, capture without a wait, glass over moving things, what a program draws anew in its window.
- [+] K11.42 Locator: a map drawn from open vector tiles without a key, this computer by the networks around it
      and the paired devices where they were last seen. The networks of Apple and Google are not spoken with
      yet, and it says so. The account, the battery and all that speaks with devices of Apple have settings.
- [~] K11.43 Maps without a key: search, ways, satellite, buildings and the globe; one map for all programs.
- [+] K11.44 Calendar, so that it is a pleasure to use every day: a line of plain words in every language makes
      an event, a year, a small month, copies by hand and by keys, and a place that opens Maps.
- [~] K11.45 One Apple Account for the system: the password goes to Apple only, a code of a device or of a phone
      is asked for, the session is in the keyring. Photos, notes (read only) and devices come through it.
      Not tried with a real account yet. People and AirTags are not told to computers.
- [+] K11.45a Restore cached Notes startup and pins, historical Photos, nearby discovery and camera capture.
      Checked yuzu/data, desktop/programs/{notes,photos,sync}, services/{nearby,optics,photos} on Linux.
      Historical photo decode, pins, camera and local discovery passed. Peer transfer needs a phone.
      Services/privacy/monitor resumes PipeWire events and safety sweeps after a manual poll, covered by Vitest.
- [~] K11.47 Restore a working AirPlay receiver and report actual phone connection capabilities.
      yuzu-mirrord, systemd/user and services/{continuity,mirror} use UxPlay with a local PIN prompt.
      Tested Wi-Fi announcement, RTSP, local PIN notification expiry, child failure and shell restart on Linux.
      Actual iPhone pairing, input and a direct locked-device session remain unverified or unsupported.
- [+] K11.48 Make widget editing reachable above windows and apply each add or drop once.
      Checked desktop/widgets/view and view/desktop with UI tests and pointer gestures in Studio WASM.
      Physical trackpad gestures need review.
- [+] K11.49 Play real video on Linux and keep viewer zoom responsive while loading and resizing.
      Checked desktop/programs/{viewer,photos,media} and host/media, services/photos/video with FFmpeg
      on synthetic MP4 files, native Viewer and Studio WASM. Other codecs need device review.
- [+] K11.43a Keep map resolution stable in motion and strengthen vegetation colours.
      maps/src/{stage,native} and styles checked with tests and a native Retina pan, zoom and resize.
      Uncached remote tiles can still take time to arrive.
- [~] K11.50 Build Yuzu, a KGX preboot picker and quiet YuzuOS startup with verbose and recovery paths.
- [~] K11.51 Reduce idle and app memory use, improve Messages, media preview, Photos and viewer gestures.
- [~] K11.52 Resize Calculator reliably and render spatial graphs using Three.js.
- [~] K11.53 Follow system units and current position in Weather, improve sky and map gestures.
- [~] K11.54 Show live desktop files and volumes by default, use shared disk art and persist visibility options.
- [~] K11.55 Draw shared file icons and play local audio inside them with progress and pause.
- [~] K11.56 Keep shaped windows backed, smooth activation and avoid startup flashes.
- [~] K11.57 Refine Quick View and share files with configurable system extensions.
- [~] K11.58 Run a private Cinema sign-in and source diagnostic bench with real CUB and Jellyfin.
- [~] K11.59 Wire Cinema pairing, track selection, playback quality and localized artwork.
- [ ] K11.60 Connect App Store discovery, installed apps and app-only updates to live catalogs.
- [ ] K11.61 Refine Music and connect account sign-in with the existing web service and Spotify.
- [ ] K11.62 Verify compatibility runtimes, per-app file access, privacy prompts and OS updates.
- [+] K11.46 People of the computer in Settings: added, changed and removed, with groups and a new password. On
      Linux through AccountsService, and Polkit asks in a dialog of the shell, also for any other program.
- [ ] K11.13 `zwlr_foreign_toplevel_manager_v1` in the compositor: remappers of keys per program (such as
      Toshy) ask it which window has the keyboard, and know no program without it.
- [ ] K11.14 The selection of a text field from outside in the engine (`setSelectionRange`), so that
      renaming a file can choose the name without its ending.
- [-] K11.19 Widget appearance and clock faces: add Mac-inspired clock variants, glass surfaces in Clear and for color clocks, and matching gallery previews.

## Publication gates (npmjs, PyPI, NuGet, crates.io, or a stable 1.0)

The source is public and alpha packages are on the private registry (K0.2, K0.9).

- [+] Owner licensing decision: Apache-2.0 (K0.4) · [ ] provenance and notice review (K8.8)
- [+] Secret and confidentiality scan before every push (done for each push since 2026-12-10)
- [+] The audit report `kazumigx-pre-extraction-audit.md` stays private (never committed)
