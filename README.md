# KazumiGX

KazumiGX (KGX) is a cross-renderer UI framework extracted from [Haus](https://github.com/resonaura/haus):
a renderer-neutral style IR, an open theme API, a namespaced effects registry, and the KazumiGX native
engine (with its Windows 95/2000/XP legacy toolchain).

The engine builds on [GPUIX](https://github.com/remorses/gpuix), [GPUI](https://github.com/zed-industries/zed/tree/main/crates/gpui), and the
work of their contributors. The upstream revisions and Haus extraction source
are recorded in [UPSTREAM.json](UPSTREAM.json).

> **Status: pre-release, private development.** Source is not yet published; npm packages are not
> released. Licensing is GPL-3.0-or-later pending an owner decision (see `docs/adr/0001-licensing.md`).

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

## Themes in one minute

```ts
import { resolveTheme, extendTheme, slot } from '@kazumigx/theme';
import { aero, aeroDark } from '@kazumigx/theme-aero';

const t = resolveTheme(aero, { ...aeroDark.selection, reducedTransparency: true });
t.material('frame'); // opaque under reduced transparency, backdrop glass otherwise
t.component('button').slot('decoration'); // { state: 'disabled' } — null disables, absent inherits
```

See `ARCHITECTURE.md` and `docs/architecture/themes.md`.
