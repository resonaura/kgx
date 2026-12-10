# Compatibility

## Renderer support for built-in effects

`EffectRegistry.resolve(id, capabilities)` decides per backend; the matrix lives in
`packages/graphics/effects/src/builtin.ts`.

| Effect                     | KazumiGX Metal/wgpu/DX11, Canvas WebGPU/WebGL2, legacy soft | D3D9 SM3                          | D3D9 SM2                          | DOM (Chromium / WebKit, Gecko)                   | native-core               |
| -------------------------- | ----------------------------------------------------------- | --------------------------------- | --------------------------------- | ------------------------------------------------ | ------------------------- |
| `haus.glass-rim.v1`        | builtin, exact                                              | builtin, exact (keyframes on CPU) | builtin, exact (keyframes on CPU) | nine-slice mask approximation                    | flat border approximation |
| `haus.liquid-glass.v1`     | builtin, exact                                              | builtin, exact                    | builtin, reduced (64-ALU)         | SVG displacement / backdrop-filter approximation | material fallback         |
| `haus.progressive-blur.v1` | builtin, exact                                              | builtin, exact                    | builtin, exact                    | masked backdrop-filter bands                     | gradient scrim            |

Backends without an entry use the portable compiled WGSL/GLSL when they report custom shader
support, otherwise the declared material fallback.
Reduced transparency always resolves to the effect's declared material fallback.

## Platforms

| Target                         | Status                                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| macOS (Metal)                  | `cargo check`/`test` pass with `runtime_shaders`; full NAPI build needs Xcode `metal` (not verified here) |
| Windows 95 / 2000 / XP         | toolchain preserved; PE import audits pass on existing Haus binaries; not rebuilt from KGX                |
| Web (DOM/Canvas), React Native | not yet extracted                                                                                         |

## Haus

Haus is unchanged. Integration (re-exporting KGX through `@haus/ui` without changing its public
API) is planned, not done.
