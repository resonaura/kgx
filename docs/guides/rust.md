<!-- SPDX-License-Identifier: Apache-2.0. -->

# Rust Guide (`kgx_sdk`)

## Prerequisites & Run

```bash
cargo run --manifest-path crates/engine/packages/sdk/Cargo.toml --example composition
```

## Safe Composition, Builder Charts & Native Themes

- `kgx_sdk::{vstack, hstack, card, heading, text, chart_view}` compose themed retained UI trees
  backed directly by `ThemeData::mizu_dark()` or `ThemeData::builtin("aero", Some("light"))`.
- `FigureBuilder::{line, area, bar, scatter, histogram, heatmap}` constructs `@kgx/charts` equivalents
  in Rust with `.theme(...)` / `.theme_data(...)`, `.to_svg()`, `.to_png()`, `.to_pdf()`, and `.to_rgba()`.
- `Window::open(WindowConfig { headless, theme, ... })` mounts `UiNode` trees and re-mounts on state
  or theme updates cleanly.

See [composition.rs](../../crates/engine/packages/sdk/examples/composition.rs) and
[quickstart.rs](../../crates/engine/packages/sdk/examples/quickstart.rs).
