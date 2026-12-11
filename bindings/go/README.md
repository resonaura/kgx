# KazumiGX for Go (`github.com/resonaura/kgx/bindings/go/kgx`)

Idiomatic cgo bindings over `libkgx_c` and `include/kgx.h`.

## Build & Test

```sh
node scripts/cargo.ts crates/engine/packages/cabi build
cd bindings/go
go test -v ./...
go run ./examples/quickstart
```
