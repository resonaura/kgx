# KazumiGX for C# / .NET 8 (`KazumiGX`)

P/Invoke `SafeHandle` bindings over `libkgx_c` packaged as a NuGet-ready .NET 8 class library.

## Build & Run Tests

```sh
node scripts/cargo.ts crates/engine/packages/cabi build
KGX_LIB_PATH="$PWD/target/debug" dotnet run --project bindings/csharp/KazumiGX.Tests
```
