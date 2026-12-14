<!-- SPDX-License-Identifier: Apache-2.0. -->

# Go Guide (`github.com/resonaura/kgx/bindings/go/kgx`)

## Prerequisites & Run

Link cgo against `target/release/libkgx_c`:

```bash
cd bindings/go
CGO_LDFLAGS="-L$(pwd)/../../target/release -lkgx_c -Wl,-rpath,$(pwd)/../../target/release" go run ./examples/composition
```

## Explicit Resource Closing, Composition, Charts & Theme Switching

- Always pair `kgx.LoadTheme(...)`, `kgx.ChartFromJSON(...)`, `kgx.NewStream(...)`, and
  `kgx.NewWindow(...)` with `defer *.Close()`.
- `win.ApplyBatch(...)` mounts and incrementally updates retained scene tuples; `win.SetImageRGBA(...)`
  uploads chart textures (`chart.ToRGBA(scale)`), and `win.GetTextJSON()` reads rendered text nodes.
- Note: Go exposes retained scene batching and texture updates on `kgx.Window`; registering native C
  event callbacks directly uses `kgx_window_set_event_callback` from `kgx.h`.

See [main.go](../../bindings/go/examples/composition/main.go) and [kgx_test.go](../../bindings/go/kgx/kgx_test.go).
