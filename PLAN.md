# KazumiGX plan

Markers: `[ ]` open · `[~]` in progress · `[+]` implemented by a non-ChatGPT agent, awaiting review · `[x]` verified.

## Phase 0 — Repository and governance

- [+] K0.1 Sibling monorepo (pnpm 11, `packages/<group>/<name>`, turbo, oxlint, prettier, vitest)
- [+] K0.2 Empty public GitHub repo `resonaura/kazumigx` created; **nothing pushed**
- [ ] K0.3 npm scope `@kazumigx` ownership — **not verified** (org lookup 404, npm not logged in)
- [~] K0.4 Licensing decision (ADR 0001) — awaiting owner
- [+] K0.5 Architecture gate `scripts/check-architecture.ts`
- [ ] K0.6 CI workflows (TS gate, Rust check, legacy Windows) — reference copy only

## Phase 1 — Extraction (preservation first)

- [+] K1.1 GPUI/GPUIX forks → `crates/` verbatim; Rust tests repointed to canonical WGSL
- [+] K1.2 Legacy Win95/2K/XP build + PE verifiers → `packages/hosts/legacy`
- [+] K1.3 Legacy packaging takes `--product <json>` and `--repo-root` (`build/product.ts`,
  validated; `products/haus.json` = Haus). `package.ts` + `legacy.nsi` carry no Haus names. With the
  Haus product, output for XP/Win95/Win2K is byte-identical to Haus `package.ts` (zip, README,
  licenses, SHA256SUMS; manifest except `pub_date`). NSIS checked by a preprocessor equivalence
  test, not by `makensis` (not installed). Kept on purpose: toolchain contracts with
  `host-legacy` (target triples `i586-haus-*`, `HAUS_*` linker/sysroot variables, `__hausRequire`,
  `haus-legacy-bundle.js`); renaming them needs a coordinated, VM-verified legacy build
- [+] K1.4 Shaders + transpiler → `@kazumigx/shaders` (byte-identical constants)
- [+] K1.5 Style IR → `@kazumigx/ir` (baseline fixture)
- [+] K1.6 Reproducible extractor `tooling/extract` with protect list

## Phase 2 — Engine capabilities and theme API

- [+] K2.1 Effects registry (namespaced ids, aliases, scoped registries, collisions, fallbacks)
- [+] K2.2 Typed recipes `@kazumigx/styles`
- [+] K2.3 Component contracts
- [+] K2.4 Theme API: tokens, layers, variants, presets, slots (null/absent), accessibility, cache
- [+] K2.5 Themes: Base, Mizu (Haus-compared), Classic 95/98/2000, Luna, Aero + Aero Dark, Metro, shadcn, HeroUI
- [+] K2.6 Pixel tests (`renderers/kgx/test/themes/pixels.test.tsx`, Metal capture on macOS): Classic
  button shows the exact two-ring bevel; Aero dialog shows the 35 % scrim and blurred, blue-tinted
  frame glass. Found and fixed: GPUI paints later inset shadows on top while CSS paints the first
  on top, so `renderer-kgx` now reverses inset shadows (bevel rings were swapped). Recorded: the
  GPUIX window root holds one child; extra top-level siblings replace each other silently.
  Haus fixed the same ordering in `d77fe0d7`; drop the extraction rewrite when the pin moves past it. Linux/Windows
  backends and the legacy software renderer are not covered by this check

## Phase 3 — Renderers and components

- [+] K3.0 Platform services (haptics, touchbar) and host contract `@kazumigx/host`
- [+] K3.1a Primitives/kit → `@kazumigx/ui` (Haus layout kept; 32/35 ported cases, 3 left in Haus)
- [+] K3.1b Kit on contracts + theme slots: `design` on `HausUiProvider`; button, card, input,
  checkbox, switch, modal; contract intents mapped per theme; legacy path byte-identical to Haus
- [+] K3.1c Contracts for the remaining kit (slider, progress, select, popover, segmented, tabs,
  menu, sheet, stepper, toolbar, alert, sidebar) via `useSkin`; `input.placeholder` (DOM/RN; GPUI
  has no placeholder colour); window contract has no kit component; provider `liquidGlass` reaches
  theme material factories; Base/Classic bind all kit contracts; 165-entry legacy fixture
- [+] K3.2 DOM renderer (135-entry Haus differential fixture)
- [+] K3.3a GPUIX adapter, now `@kazumigx/renderer-kgx` (6 Haus test files ported)
- [+] K3.9 Rename the engine renderer `renderer-gpui` → `renderer-kgx` (`Kgx*`, `KGX_CONTENT_HOST`)
  via extractor rewrites; Rust crates keep upstream names; Haus aliases belong to K5
- [+] K3.3b Engine drag test (Haus lens-drag GPUIX case, dock part stays in Haus); optional
  `@kazumigx/canvas-kgx` (`KGX_CANVAS_HOST`) and `@kazumigx/terminal`; Haus canvas-and-terminal
  test ported (5/5)
- [+] K3.4a `@kazumigx/platform-materials`: AppKit glass/vibrancy, Windows DWM/acrylic, Linux shell
  blur from Haus `src/platform` (6 Haus test files, 28/28); host types and logger local, YuzuOS id
  configurable, Windows paths take a structural `NativeWindow` instead of Electron
- [+] K3.4b `@kazumigx/host-electron`: window chrome controller (extracted, app options), failure
  reports (extracted), sender-checked IPC router, navigation guard, menus, text-file picker, preload
  bridge; renderer payloads validated (Haus trusts them). Haus `will-navigate` allows any origin
  that starts with the dev-server origin (`localhost:51730` passes for `:5173`); KGX compares
  origins exactly
- [+] K3.4c `@kazumigx/platform-desktop`: clipboard, open/save dialogs, native context menus,
  `acquireProcessOwner` (single instance; `lockName`, Haus uses `hub-session.lock`), AppKit quit
  hooks, OS keyring entry (Haus 4 test files 11/11). Not extractable from Haus: tray (not in Haus;
  upstream zed `ebcbb242`), auto-update (gpuix-native `updater.rs` + Haus signing), custom
  protocols (Haus camera media only). Still in Haus: `window-controls.ts` (needs `@kazumigx/ui`
  tokens + GPUIX, belongs beside `renderer-kgx`), `appearance.ts`, Hub/HA session storage
- [ ] K3.6 Canvas WASM · [ ] charts, three.js canvas packages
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

## Phase 4 — Compiler, CLI, tooling (not started)

- [~] K4.1 Style compiler: Tailwind/HeroUI parsers extracted (`@kazumigx/compiler`); diagnostics, CSS/SCSS input open
- [ ] K4.2 `kazumigx` CLI · K4.3 Theme Studio · K4.4 Benchmarks

## Phase 5 — Haus integration (not started; Haus is untouched)

- [ ] K5.1 `@haus/ui` re-exports KGX without public API change; Haus checks green
      (alias `Kgx*` → `Gpui*`; Haus's `GPUIX_CONTENT_HOST` must include `KGX_CANVAS_HOST`; the
      `HomeCategoryDock` drag-hover assertions stay in Haus's lens-drag test)

## Publication gates (all required before pushing source or publishing npm)

- [ ] Owner licensing decision · [ ] provenance/notice review · [ ] secret/confidentiality scan
- [ ] audit report excluded (`kazumigx-pre-extraction-audit.md` is private) · [ ] owner approval to push
