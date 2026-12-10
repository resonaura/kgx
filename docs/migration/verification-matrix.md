# Verification matrix

Observed on macOS arm64, Node 26.13.1, pnpm 11.22.0, Rust 1.98.1 (rustup; Homebrew 1.87 bypassed).
Only Command Line Tools installed → Rust checks use `--features kgx_platform/runtime_shaders`.

| Check                                | Command                                                              | Result                                  |
| ------------------------------------ | -------------------------------------------------------------------- | --------------------------------------- |
| KazumiGX native compiles at new path | `pnpm rust:check`                                                    | PASS                                    |
| KazumiGX native unit tests           | `cargo test --release --lib --features kgx_platform/runtime_shaders` | PASS 314                                |
| Legacy renderer + text tests         | `cargo test --release -p kgx_windows_legacy -p kgx_cosmic_text`      | PASS 16 + 22                            |
| Legacy renderer, Win95 features      | `… -p kgx_windows_legacy --features target-win95`                    | PASS 16                                 |
| Win95 PE audit (Haus binary)         | `verify-pe-win95.mjs <exe>`                                          | PASS (9 DLLs, 243 symbols, no SSE/i686) |
| Win2K PE audit (Haus binary)         | `verify-pe-xp.mjs --target win2k-i586 <exe>`                         | PASS (13 DLLs, 292 symbols)             |
| Shader constants current             | `pnpm --filter @kazumigx/shaders compile:check`                      | PASS; identical to Haus                 |
| KazumiGX WGSL copy drift             | `shaders/test/drift.test.ts`                                         | PASS                                    |
| IR baseline vs Haus                  | `ir/test/baseline.test.ts`                                           | PASS; mutation detected                 |
| Mizu materials vs Haus               | `themes/mizu/test/mizu.test.ts`                                      | PASS                                    |
| Themes resolve all combos            | `themes/*/test/*.test.ts`                                            | PASS; Metro flatness mutation detected  |
| Unit tests                           | `pnpm vitest run`                                                    | PASS 61, 2 skipped (capture-only)       |
| Types                                | `tsc -p` per package (14)                                            | PASS                                    |
| Lint / format / architecture         | `pnpm lint`, `pnpm format:check`, `pnpm architecture:check`          | PASS                                    |
| TS build                             | `pnpm build`                                                         | PASS (14 packages)                      |

## Not verified

- `pnpm build:native` (NAPI release build): needs Xcode `metal`; also picks Homebrew rustc unless
  PATH is fixed. Not run.
- Rebuilding Win95/2K/XP binaries from KGX (requires xwin sysroots + isolated VM testing).
- Pixel output of any theme on any renderer; KazumiGX handling of inset shadows / backdrop materials.
- Haus-side checks: Haus is unchanged.
