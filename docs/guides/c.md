<!-- SPDX-License-Identifier: Apache-2.0. -->

# C (C99 ABI Host) Guide (`kgx.h`)

## Prerequisites & Build

Build `libkgx_c` once from `crates/engine/packages/cabi`:

```bash
cargo build --manifest-path crates/engine/packages/cabi/Cargo.toml --release
```

Compile any C99 host application linking against `libkgx_c`:

```bash
clang -std=c99 -Icrates/engine/packages/cabi/include \
  crates/engine/packages/cabi/examples/composition_c.c \
  -Ltarget/release -lkgx_c -Wl,-rpath,"$(pwd)/target/release" -o kgx_c_ex
./kgx_c_ex
```

## Retained Scene Composition, Events & Themes

- **Themes:** `kgx_theme_load("mizu", "dark")` / `kgx_theme_load("aero", "light")`, color lookup
  via `kgx_theme_color_rgba(...)`, JSON import/export via `kgx_theme_from_json` / `kgx_theme_to_json`.
- **Windows & Batch Updates:** `kgx_window_new(options_json, headless)` creates an OS or headless GPU
  window. Apply retained element batches (`createElement`, `setStyle`, `setText`, `setEventListener`,
  `appendChild`, `setRoot`) via `kgx_window_apply_batch`, register event listeners with
  `kgx_window_set_event_callback`, and upload chart RGBA pixels with `kgx_window_set_image_rgba`.

## Ownership & Memory Lifetime Rules

Every handle/allocation returned by `kgx.h` has a paired free function:

- `kgx_theme_t *` -> `kgx_theme_free(theme)`
- `kgx_chart_t *` -> `kgx_chart_free(chart)`
- `kgx_stream_t *` -> `kgx_stream_free(stream)`
- `kgx_window_t *` -> stop headless loop (`kgx_window_stop_headless`), then `kgx_window_free(win)`
- `char *` strings -> `kgx_string_free(str)`
- `kgx_bytes_t` -> `kgx_bytes_free(bytes)`
- `kgx_rgba_t` -> `kgx_rgba_free(rgba)`

See [composition_c.c](../../crates/engine/packages/cabi/examples/composition_c.c).
