<!-- SPDX-License-Identifier: Apache-2.0. -->

# KazumiGX Language Guides & Runnable Examples

Every language SDK renders against the unified KazumiGX engine, `@kgx/charts` visual grammar, and
multi-theme token palettes (`mizu`, `aero`, `base`, `classic`, `luna`, `metro`).

| Language           | Package / ABI                            | Example File                                                                            | Guide                            |
| ------------------ | ---------------------------------------- | --------------------------------------------------------------------------------------- | -------------------------------- |
| TypeScript / React | `@kgx/ui`, `@kgx/charts`                 | [showcase-app.test.tsx](../../packages/components/charts/test/showcase-app.test.tsx)    | [typescript.md](./typescript.md) |
| C (C99 ABI)        | `crates/engine/packages/cabi` (`kgx.h`)  | [composition_c.c](../../crates/engine/packages/cabi/examples/composition_c.c)           | [c.md](./c.md)                   |
| C++17              | `bindings/cpp` (`kgx.hpp`)               | [composition.cpp](../../bindings/cpp/examples/composition.cpp)                          | [cpp.md](./cpp.md)               |
| Python             | `bindings/python` (`kgx`)                | [interactive_composition.py](../../bindings/python/examples/interactive_composition.py) | [python.md](./python.md)         |
| C# (.NET)          | `bindings/csharp` (`KazumiGX`)           | [Program.cs](../../bindings/csharp/Examples/Program.cs)                                 | [csharp.md](./csharp.md)         |
| Go                 | `bindings/go` (`kgx`)                    | [main.go](../../bindings/go/examples/composition/main.go)                               | [go.md](./go.md)                 |
| Rust               | `crates/engine/packages/sdk` (`kgx_sdk`) | [composition.rs](../../crates/engine/packages/sdk/examples/composition.rs)              | [rust.md](./rust.md)             |

## Migration Overviews

- [Component Catalogue & Platform Coverage](../architecture/components/catalogue.md)
- [Generated Language Catalogue Coverage](../../bindings/coverage.md)
