<!-- SPDX-License-Identifier: Apache-2.0. -->

# C# / .NET Guide (`KazumiGX`)

## Prerequisites & Run

Point `KGX_LIB_PATH` to the compiled `libkgx_c` directory and run via `dotnet`:

```bash
KGX_LIB_PATH="$(pwd)/target/release" dotnet run --project bindings/csharp/Examples/CompositionApp.csproj
```

## SafeHandle Lifetime, Composition, Charts & Theme Switching

- `KgxTheme.Load("mizu", "dark")` / `KgxTheme.Load("aero", "light")`, `KgxChart`, `KgxStream`,
  and `KgxWindow` implement `SafeHandle` (`using var` disposes native C ABI handles reliably).
- `win.ApplyBatch(...)` creates and mutates retained scenes (`createElement`, `setStyle`, `setText`,
  `appendChild`, `setRoot`), while `win.SetImageRgba(...)` uploads chart RGBA textures rendered by
  `KgxChart.ToRgba(scale)`.
- Note: C# currently exposes retained batch/texture/tick/text APIs directly on `KgxWindow`; native
  C event callbacks (`kgx_window_set_event_callback`) live in `kgx.h`.

See [Program.cs](../../bindings/csharp/Examples/Program.cs) and [KazumiGX.Tests/Program.cs](../../bindings/csharp/KazumiGX.Tests/Program.cs).
