# KazumiGX C++17 Wrapper (`kgx.hpp`)

Header-only C++17 RAII bindings over the KazumiGX C99 ABI (`kgx.h` / `libkgx_c`).

## Build & Test

```sh
node scripts/cargo.ts crates/engine/packages/cabi build
clang++ -std=c++17 -Wall -Wextra -Werror \
  -Ibindings/cpp/include -Icrates/engine/packages/cabi/include \
  bindings/cpp/tests/test_kgx.cpp \
  -Ltarget/debug -Wl,-rpath,$PWD/target/debug -lkgx_c -o target/debug/kgx_cpp_test
./target/debug/kgx_cpp_test
```
