# Evidence for finished plan items

Moved verbatim from `PLAN.md` on 2026-12-10 to keep the plan short. Hashes are as recorded then;
Haus `d77fe0d7`, `f1aa713e`, `20be7860` are now `f66ab5a1`, `dec03d2e`, `390bd836` (same trees).

## K5.2

- [+] K5.2 Haus consumes KGX from the registry (Haus plan P70); merged into Haus `main`.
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

  Done in Haus (`dec03d2e`, `390bd836`): framework sources and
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
  Haus on alpha.1 (`7530c8bd`, Haus `main` since 2026-12-10): every `@kgx/*` pin and the
  lockfile (only `@kgx` entries changed); the Electron renderer imports `resolveTerminalPalette`
  from `@kgx/terminal/theme`; Metro no longer strips the `react-native` condition. Verified
  2026-12-10: `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm rules:check`,
  `pnpm architecture:check`, `git diff --check`, `desktop:build` (renderer has no native canvas
  code), `build:gpui`, `build:web`, and `expo export` for iOS and Android. The iOS source map
  shows 351 `@kgx` modules, all from `dist`, and one React, React Native and react-native-svg.
  Haus history has no AI co-author lines: three local commits had one removed before the push
  (trees unchanged; `d77fe0d7`, `f1aa713e`, `20be7860` became `f66ab5a1`, `dec03d2e`,
  `390bd836`). The merge commit says `[skip ci]`, so it published no helper image; the
  `helper-{arch}` 0.3.76 image is built only when the owner runs or triggers the workflows.
  Not verified: the apps running on a device or simulator; full `pnpm check` (needs OpenSSL 3).
  Acceptance: all green; no production Hub, device or
  HomeKit touched

## K5.4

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
    happy-dom (`test/web`). Shipped in alpha.1 (`@kgx/ui/web`). Haus keeps domain code only: cameras,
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
    they are on the registry since alpha.1

## K8.3

- [+] K8.3 zed#67917 per-window glyph and font cache, adapted (`277bbc4`, pushed):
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

## K8.4

- [+] K8.4 zed#67222 persistent layout nodes: ALREADY IMPLEMENTED in KGX's retained layout.
  Added `kgx/src/taffy/retention.rs`: six window-level equivalence tests, including rem
  size changes and reused element ids. `taffy.rs` compares painted output and hitbox
  bounds, clips and behavior over 224 seeded changes against fresh windows; test write
  counts now accumulate across frames. All 320 kgx lib tests pass on macOS; other
  platforms are not verified.

## K8.5a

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

## K8.5b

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

## K8.5c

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
