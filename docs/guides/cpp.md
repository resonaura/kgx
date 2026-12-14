<!-- SPDX-License-Identifier: Apache-2.0. -->

# C++17 Guide (`kgx.hpp`)

## Prerequisites & Build

`bindings/cpp/include/kgx.hpp` provides header-only RAII move-only wrappers over `kgx.h`.

```bash
c++ -std=c++17 -Ibindings/cpp/include -Icrates/engine/packages/cabi/include \
  bindings/cpp/examples/composition.cpp \
  -Ltarget/release -lkgx_c -Wl,-rpath,"$(pwd)/target/release" -o kgx_cpp_ex
./kgx_cpp_ex
```

## RAII Ownership, Scenes, Charts & Live Theme Switching

- `kgx::Theme::load("mizu", "dark")` and `kgx::Theme::load("aero", "light")` resolve theme tokens
  cleanly via `color_rgba(token)` without manual `free()` calls.
- `kgx::Chart::from_json(spec, &theme)` renders SVG, PNG, PDF, and RGBA textures (`to_rgba(scale)`).
- `kgx::Window(options, headless)` accepts retained batches (`apply_batch(...)`), GPU pixel uploads
  (`set_image_rgba(id, rgba)`), frame ticks (`tick()`), and inspects text via `get_text_json()`.

See [composition.cpp](../../bindings/cpp/examples/composition.cpp) and [test_kgx.cpp](../../bindings/cpp/tests/test_kgx.cpp).
