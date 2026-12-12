<img src="assets/brand/kgx.png" width="96" alt="KazumiGX logo" />

# KazumiGX

KazumiGX (KGX) is a cross-renderer UI framework extracted from [Haus](https://github.com/resonaura/haus):
a renderer-neutral style IR, an open theme API, a namespaced effects registry, and the KazumiGX native
engine (with its Windows 95/2000/XP legacy toolchain).

The engine builds on [GPUIX](https://github.com/remorses/gpuix), [GPUI](https://github.com/zed-industries/zed/tree/main/crates/gpui), and the
work of their contributors. The upstream revisions and Haus extraction source
are recorded in [UPSTREAM.json](UPSTREAM.json).

> **Status: alpha.** Packages ship as `0.1.0-alpha.*` from the KazumiGX registry (see Install);
> APIs still change. Licensed under Apache-2.0 (see `LICENSE` and `docs/adr/0001-licensing.md`).

## Install

Packages are published to the KazumiGX registry, not npmjs (the `@kgx` scope there belongs to
someone else). Point the scope at it once per project, then install as usual:

```sh
echo '@kgx:registry=https://npm.rsnra.com/' >> .npmrc
pnpm add @kgx/ui @kgx/theme-mizu
```

Reading needs no account. pnpm 11 holds back versions younger than `minimumReleaseAge`; add
`'@kgx/*'` to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` to take new releases at once.
Maintainers publish with `node tooling/release/manifests.ts <version>`, then
`pnpm -r publish --filter "./packages/**" --filter ./apps/cli` while logged in to the registry (the engine packages
`@kgx/native` and `@kgx/react` publish from CI with every platform binary).

## Layout

| Path                    | What                                                                              |
| ----------------------- | --------------------------------------------------------------------------------- |
| `packages/graphics/*`   | `shaders` (canonical WGSL/GLSL + transpiler), `effects` (registry, fallbacks)     |
| `packages/core/*`       | `ir` (style IR), `styles` (typed recipes), `contracts` (component slots), `theme` |
| `packages/themes/*`     | `base`, `mizu`, `classic`, `luna`, `aero`, `metro`, `shadcn`, `heroui`            |
| `packages/hosts/legacy` | Win95/2K/XP build + PE verification tooling                                       |
| `crates/engine`         | KazumiGX Rust runtime and JavaScript bindings (see `PRESERVATION.md`)             |
| `tooling/extract`       | Reproducible extraction from a pinned Haus commit                                 |

## Commands

```bash
pnpm install
pnpm typecheck && pnpm test && pnpm lint && pnpm format:check && pnpm architecture:check
pnpm build            # TypeScript packages
pnpm rust:check       # KazumiGX native with the pinned toolchain
pnpm engine:test      # engine JS tests, on a built engine
pnpm templates:check  # kgx create templates end to end (network; --workspace for unreleased)
```

## CLI

`kgx` (`@kgx/cli`, published from the release after 0.1.0-alpha.2) starts projects and compiles
stylesheets. From the workspace, build it with `pnpm build` and run `node apps/cli/dist/bin.js`.

- `kgx create my-app` writes a web app (React, Vite, the DOM renderer, Mizu) with every `@kgx/*`
  package pinned to the CLI's own release and `.npmrc` pointing at the registry. `--template empty`
  writes the shared app without a target; `--template desktop` opens it in a native window drawn
  by the KazumiGX engine (Bun 1.4+, `pnpm build` compiles one executable); `--template mobile`
  is Expo for iOS and Android. `--dry-run` lists the files; existing files are never
  overwritten. A cross-platform template follows (ADR 0002).
- `kgx compile theme.scss` prints JSON style IR. It infers CSS or SCSS from the extension; use
  `--format css|scss` with stdin (`-`). Diagnostics go to stderr; syntax errors and `--strict`
  diagnostics exit with status 1 before emitting JSON.
- `kgx catalogue --package <dir> --out catalogue.json --coverage coverage.md` describes every
  component and service a package exports, from its TypeScript sources, for bindings in other languages
  (ADR 0006); `--check` fails when the files are out of date. `pnpm catalogue` writes KGX's own
  to `bindings/`. `@kgx/runtime` speaks the UI protocol those bindings drive
  (`docs/architecture/protocol.md`).

## Themes in one minute

```ts
import { resolveTheme, extendTheme, slot } from '@kgx/theme';
import { aero, aeroDark } from '@kgx/theme-aero';

const t = resolveTheme(aero, { ...aeroDark.selection, reducedTransparency: true });
t.material('frame'); // opaque under reduced transparency, backdrop glass otherwise
t.component('button').slot('decoration'); // { state: 'disabled' } — null disables, absent inherits
```

See `ARCHITECTURE.md` and `docs/architecture/themes.md`.

## Acknowledgments

KazumiGX would not exist without GPUI. Zed Industries built a GPU-accelerated UI framework for
their editor and published it as open source under the Apache License; its element model, layout,
text system and platform layers are still the core of the KazumiGX engine. Thank you to the
Zed team and to everyone who has contributed to GPUI, in the Zed repository and now in
[zed-industries/gpui](https://github.com/zed-industries/gpui).

[GPUIX](https://github.com/remorses/gpuix), by [remorses](https://github.com/remorses) and its
contributors, showed that GPUI could be driven from Node.js and React, and its bindings and
reconciler are where KazumiGX's JavaScript side began. Thanks also to the projects whose fixes
and code KazumiGX carries: [gpui-ce](https://github.com/gpui-ce/gpui-ce),
[Sonora's GPUI](https://github.com/sonorahq/gpui) and [Comet](https://github.com/zeronsh/comet).

KazumiGX started as the interface layer of [Haus](https://github.com/resonaura/haus), a home
automation system, built on GPUI and GPUIX. As it grew renderers for the DOM, WebAssembly and
React Native, an open theme system and its own platform toolkit, it became a project of its own.
The engineering it inherits is theirs; the mistakes in what we built on it are ours.

These thanks are not the legal notices: the licences and attributions the upstream code requires
are in each package's `LICENSE` and `THIRD_PARTY_NOTICES.md`, and the upstream revisions are in
[UPSTREAM.json](UPSTREAM.json) and [docs/upstream](docs/upstream/workflow.md).
