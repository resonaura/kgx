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
- [ ] K1.3 Generalize legacy build scripts (product name, NSIS, paths) away from Haus
- [+] K1.4 Shaders + transpiler → `@kazumigx/shaders` (byte-identical constants)
- [+] K1.5 Style IR → `@kazumigx/ir` (baseline fixture)
- [+] K1.6 Reproducible extractor `tooling/extract` with protect list

## Phase 2 — Engine capabilities and theme API

- [+] K2.1 Effects registry (namespaced ids, aliases, scoped registries, collisions, fallbacks)
- [+] K2.2 Typed recipes `@kazumigx/styles`
- [+] K2.3 Component contracts
- [+] K2.4 Theme API: tokens, layers, variants, presets, slots (null/absent), accessibility, cache
- [+] K2.5 Themes: Base, Mizu (Haus-compared), Classic 95/98/2000, Luna, Aero + Aero Dark, Metro, shadcn, HeroUI
- [ ] K2.6 Verify GPUIX renders inset shadows (Classic bevels) and backdrop materials (Aero)

## Phase 3 — Renderers and components (not started)

- [ ] K3.1 Extract primitives/kit/components from Haus `packages/ui` onto contracts + slots
- [ ] K3.2 DOM renderer · K3.3 GPUIX adapter · K3.4 Electron host · K3.5 React Native/Reanimated · K3.6 Canvas WASM

## Phase 4 — Compiler, CLI, tooling (not started)

- [ ] K4.1 Style compiler (optional Tailwind/CSS/SCSS input, diagnostics)
- [ ] K4.2 `kazumigx` CLI · K4.3 Theme Studio · K4.4 Benchmarks

## Phase 5 — Haus integration (not started; Haus is untouched)

- [ ] K5.1 `@haus/ui` re-exports KGX without public API change; Haus checks green

## Publication gates (all required before pushing source or publishing npm)

- [ ] Owner licensing decision · [ ] provenance/notice review · [ ] secret/confidentiality scan
- [ ] audit report excluded (`kazumigx-pre-extraction-audit.md` is private) · [ ] owner approval to push
