# KazumiGX

KazumiGX (KGX) is a cross-renderer UI framework extracted from [Haus](https://github.com/resonaura/haus):
a renderer-neutral style IR, an open theme API, a namespaced effects registry, and the KazumiGX native
engine (with its Windows 95/2000/XP legacy toolchain).

The engine builds on [GPUIX](https://github.com/remorses/gpuix), [GPUI](https://github.com/zed-industries/zed/tree/main/crates/gpui), and the
work of their contributors. The upstream revisions and Haus extraction source
are recorded in [UPSTREAM.json](UPSTREAM.json).

> **Status: alpha.** Packages ship as `0.1.0-alpha.*` from the KazumiGX registry (see Install);
> APIs still change. Licensing is GPL-3.0-or-later pending an owner decision (see `docs/adr/0001-licensing.md`).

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
`pnpm -r publish --filter "./packages/**"` while logged in to the registry (the engine packages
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
```

## CLI

Build the workspace with `pnpm build` and run
`node apps/cli/dist/bin.js compile theme.scss`. The CLI infers CSS or SCSS from
the extension. Use `--format css` or `--format scss` with stdin (`-`) or another
extension. Output is JSON, and diagnostics go to stderr. Syntax errors and
`--strict` diagnostics exit with status 1 before emitting JSON.

The CLI package exposes `kgx` as its executable.

## Themes in one minute

```ts
import { resolveTheme, extendTheme, slot } from '@kgx/theme';
import { aero, aeroDark } from '@kgx/theme-aero';

const t = resolveTheme(aero, { ...aeroDark.selection, reducedTransparency: true });
t.material('frame'); // opaque under reduced transparency, backdrop glass otherwise
t.component('button').slot('decoration'); // { state: 'disabled' } — null disables, absent inherits
```

See `ARCHITECTURE.md` and `docs/architecture/themes.md`.
