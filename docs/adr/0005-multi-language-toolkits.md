# ADR 0005 — Multi-language toolkits, C ABI, theme export and shared chart core

Status: **proposed** (K8.11). §3 (the Rust chart core) and retained-tree windows as the
user-facing API are superseded by [ADR 0006](0006-every-language.md) (owner, 2026-12-11).

## Context

KazumiGX's core theme engine (`@kgx/theme`), style IR (`@kgx/ir`), chart builders (`@kgx/charts`),
and React reconciler (`@kgx/react`) are authored in TypeScript, while the native GPU runtime
(`crates/engine/runtime` and `crates/engine/packages/native`) is Rust. Reaching Python (for data
science, ML plotting, notebooks, and desktop tools), C++, C#, Go, and Rust without duplicating
rendering, themes, or charting logic requires:

1. A stable native boundary that every language can bind to.
2. A data representation of resolved KGX themes so every host renders Mizu, Aero, Classic, Luna,
   Metro, HeroUI, shadcn, Base, and custom themes with identical colors, typography, radii, and
   surface looks.
3. A clear decision on where the chart engine lives and how it compares to `@kgx/charts` (TS).

## Decision

### 1. One C99 ABI over the engine (`kgx_c` + `include/kgx.h`)

A single crate (`crates/engine/packages/cabi`, `cdylib` + `staticlib` + `rlib`) exposes a C99
header (`include/kgx.h`) with opaque handles, explicit `*_free` destructors, status codes
(`kgx_status_t`), `kgx_abi_version()`, and thread-local `kgx_last_error()`. It covers:

- **Themes:** list built-in themes, load by `(name, appearance)` or custom exported JSON, query
  resolved RGBA tokens, and serialize back to JSON.
- **Charts (static & streaming):** construct figures from declarative JSON specs, render crisp
  **SVG**, HiDPI **PNG**, raw **RGBA** pixel buffers (for zero-copy GPU upload), and vector
  **PDF 1.4**, plus fixed-capacity ring-buffer streams (`kgx_stream_*`) for realtime telemetry and
  training curves.
- **Native windows, retained scenes & fonts:** wrap `kgx-native`'s `EmbeddedKazumiGXRenderer`
  (real GPU windows on desktop plus `headless` mode for automated tests), retained-tree JSON
  batches, direct RGBA image texture uploads (`kgx_window_set_image_rgba`), font registration and
  enumeration (`kgx_window_register_font`, `kgx_window_list_fonts_json`), event callbacks, and
  frame ticking.

### 2. Themes exported as deterministic data (`@kgx/theme`)

`@kgx/theme` adds `exportThemeData(resolved)` producing schema-v1 JSON (`ExportedThemeData`):

- Identity and selection metadata (`id`, `name`, `family`, `variant`, `appearance`, `paletteId`,
  `materialPolicy`, `overlayPolicy`, `densityId`, `density`).
- Every `SemanticColorToken` resolved through the exact OKLCH -> sRGB math used by `@kgx/host`
  into `{ rgba: [r, g, b, a], hex, css }`, plus the ordered `chartSeries` categorical palette.
- `fontFamilies`, `radii`, `blur`, `overlay`, resolved `materials` IR (with nested `ColorValue`
  nodes resolved to concrete `ExportedColor`), and `tokens`.

`tooling/themes/export.ts` exports all built-in KGX themes and presets into
`crates/engine/packages/charts/themes/` (with `--check` drift verification) so non-TS hosts embed
identical tokens without re-implementing TypeScript theme inheritance or material factories.
Applications with custom themes export them with `exportThemeData()` and load them via
`ThemeData::from_json` / `kgx_theme_from_json`.

### 3. Shared Rust chart core (`kgx_charts`) vs `@kgx/charts` (TS)

The chart core for all native/multi-language toolkits lives in pure Rust
(`crates/engine/packages/charts`, crate `kgx_charts`), implementing:

- Exact algorithm parity for decimation (`lttb`, `minmax`, `smart_extrema`) and nice/log scales.
- Statistical helpers (Freedman-Diaconis / Sturges histograms, box-plot quartiles & outliers,
  linear regression, rolling statistics).
- Chart builders (line, multi-series line/area, grouped/stacked/horizontal bar, scatter, histogram,
  boxplot, heatmap/confusion matrix, sparkline) styled in Mizu dark by default or any KGX theme.
- Static renderers: SVG 1.1, HiDPI PNG / raw RGBA via `resvg` 0.46 + `tiny-skia` (already in the
  engine workspace lockfile), and a pure-Rust vector PDF 1.4 writer (zero GPL/external binaries).
- Realtime ring-buffer streaming (`StreamChart`).

`@kgx/charts` (TS) remains the default for browser DOM and React Native apps so web bundles avoid
mandatory WASM overhead. Optional N-API/WASM delegation from TS to `kgx_charts` can be evaluated
separately once benchmark evidence is gathered.

#### Head-to-head benchmark (`kgx_charts` Rust vs `@kgx/charts` TS)

Measured locally on macOS arm64 (`node tooling/charts/bench.ts`, Node v26.13.1 vs Rust release,
median of 10–15 iterations after warmup, cold uncached arrays of 100,000 points decimated to 500):

| Workload                                 | `@kgx/charts` (TS) | `kgx_charts` (Rust) |   Speedup |
| ---------------------------------------- | -----------------: | ------------------: | --------: |
| LTTB 100k -> 500                         |           1.648 ms |            0.222 ms |  **7.4x** |
| SmartExtrema 100k -> 500                 |           0.836 ms |            0.297 ms |  **2.8x** |
| 3×100k multi-series scene (+SVG in Rust) |          48.531 ms |            2.479 ms | **19.6x** |

Rust delivers 2.8x–19.6x lower cold latency even when including full SVG serialization, confirming
`kgx_charts` as the shared core for Python, C++, C#, Go, and Rust (and a strong future candidate
for optional native/WASM acceleration of `@kgx/charts` on ultra-large TS datasets).

### 4. Per-language toolkits

- **Python (`bindings/python`, PyO3 + maturin):** `import kgx` — Mizu-themed plotting API
  (`line`, `bar`, `scatter`, `hist`, `box`, `heatmap`, `sparkline`, `Figure`, `Stream`), direct
  NumPy & pandas support (duck-typed without hard dependencies), Jupyter `_repr_svg_()` /
  `_repr_png_()`, static SVG/PNG/PDF save, plus declarative UI widgets and live GPU windows.
- **Rust (`crates/engine/packages/sdk`, crate `kgx_sdk`):** safe idiomatic Rust facade over
  `kgx_charts` and `kgx-native`'s embedded window/scene API.
- **C++ (`bindings/cpp`, C++17 header-only `include/kgx.hpp`):** RAII wrappers over `kgx.h`.
- **C# (`bindings/csharp`, .NET 8 `KazumiGX`):** P/Invoke `SafeHandle` bindings over `libkgx_c`,
  packaged as a NuGet-ready `.csproj`.
- **Go (`bindings/go`, cgo module `github.com/resonaura/kgx/bindings/go/kgx`):** idiomatic Go
  bindings over `kgx.h`.

## Consequences

- Every language binding shares one theme schema, one chart renderer, and one native window/scene
  ABI, eliminating visual drift across Python, C++, C#, Go, Rust, and TypeScript.
- All new crates and bindings stay strictly Apache-2.0 with no GPL/LGPL/AGPL dependencies.
- Local verification runs on macOS arm64 (Rust, C, C++, Python/uv, Go, .NET 8); Windows and Linux
  runtime execution remain explicitly **NOT VERIFIED** until tested on those OSes.
- Publishing to PyPI, NuGet, crates.io, or the Go module proxy is gated on separate explicit owner
  approval (`PLAN.md` publication gates).
