<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# Engine compositor, analytical Liquid Glass, native motion and incremental rendering

Architecture of the KGX engine renderer: the runtime's compositor hooks, the native package's
compositor features, the analytical Liquid Glass shader, the native motion engine, incremental
GPU rendering, and the `@kgx/renderer-native` style lowering. Moved from Haus
`docs/architecture/gpui/compositor.md` (KGX K5.4); `docs/migration/extraction-manifest.md` maps
the old Haus paths. Examples that name Haus screens (`HomeCategoryDock`, `main-scroll`) and the
measurements at the end come from Haus, the first application on the engine.

## Layout

- `crates/engine/runtime`: the minimized runtime workspace extracted from Zed's GPUI, without
  the editor, AI and LSP crates. Its crates are listed in `crates/engine/runtime/crates`
  (`kgx`, `kgx_apple`, `kgx_wgpu`, `kgx_macos`, `kgx_linux`, `kgx_windows`, `kgx_web`,
  `kgx_platform`, and supporting crates such as `scheduler`, `sum_tree` and `zlog`).
  `kgx_compositor` is something else: a Wayland compositor for desktop shells (ADR 0010).
- `crates/engine/packages/native` (`@kgx/native`): Rust N-API/WASM core. `crates/engine/packages/react`
  (`@kgx/react`): the React reconciler and test renderer (`@kgx/react/testing`).
- `packages/renderers/native` (`@kgx/renderer-native`): `KGX_CONTENT_HOST` and the style lowering
  described at the end.
- `tooling/upstream`: Haus's upstream-tracking scripts, copied verbatim (`fork.ts` with
  `--upstream-check`, `--upstream-diff`, `--prune`; `prune-workspace.ts`).

## Runtime background-shader hook

Custom shaders in `crates/engine/runtime/crates/kgx/src/shader.rs` prepend `SHADER_PRELUDE` (and
`SHADER_BACKDROP_DECLS` when `.samples_backdrop(true)` is set), exposing `ShaderInput`, `fbm`,
`dither`, `mix_oklab`, and `sample_backdrop(uv)` / `sample_backdrop_screen(device_pos)`. Fragment
entry points return **straight alpha** sRGB `vec4<f32>`; `kgx_shader_fragment` multiplies
`instance.opacity` and premultiplies before blending.

- `Style::paint_with_background(...)` and `Style::paint_sharp_with_background(...)`
  (`kgx/src/style.rs`) call an optional `paint_background(bounds, corner_radii, smoothing, window, cx)`
  right after solid, gradient and backdrop-blur fills and before `paint_inset_shadows`, keeping
  `visuals_visible` culling.
- `Interactivity::paint_background_shader(shader, instance)` (`kgx/src/elements/div.rs`) stores
  ordered `background_shaders` and forwards them through `Style::paint_with_background`, so
  containers composite optical shaders on Metal (`kgx_apple`, `to_msl`), WebGPU/WGPU (`kgx_wgpu`)
  and DirectX (`to_hlsl`) via `naga`.

## Native compositor features (`compositor.rs`, `style.rs`)

`crates/engine/packages/native/src/compositor.rs` compiles and caches GPU shaders and maps
`StyleDesc` fields in `apply_compositor_styles`, `apply_background_shaders` and `scroll_shadow.rs`:

- **2D affine transforms and inverse hit-testing**: `TransformDesc` (`translateX`, `translateY`,
  `scale`, `scaleX`, `scaleY`, `rotate`, `skewX`, `skewY`, or a 6-element CSS
  `matrix: [a, b, c, d, tx, ty]`) plus `TransformOriginDesc` decompose by 2D QR decomposition,
  matching `Filter::forward_matrix()`, into `layer_scale_xy`, `layer_rotate`, `layer_skew`,
  `layer_translate` and `layer_scale_origin`. Hit-testing projects the pointer through the inverse
  layer transform.
- **Squircles, shadows and glow**: `cornerSmoothing` (0.0–1.0) lowers to continuous corners.
  `collect_box_shadows` lowers multi-entry `boxShadow` arrays plus two concentric `GlowDesc` halo
  shadows (`blur_radius` clamped to `200`, `intensity` to `2.0`).
- **Masks and edge fades**: `MaskDesc` (`fadeTop`, `fadeBottom`, `fadeLeft`, `fadeRight`) maps to
  `fade_edges` and `fade_sides`; `scroll_shadow.rs` uses native fade masks for `mode: "fade"`.
- **Gradients**: two-stop linear gradients stay on the native `linear_gradient` quad fast path;
  multi-stop, `radial-gradient` and `conic-gradient` (optional `colorSpace: 'oklab'`) use
  `src/shaders/gradient.wgsl`.
- **Custom WGSL shaders**: `CustomShaderDesc` validates and caches user WGSL
  (`CUSTOM_SHADER_CACHE`) with optional `samplesBackdrop`, `backdropBlurRadius`, `params` (up to
  16 `f32`) and `colors` (up to 4 RGBA).

## Analytical Liquid Glass shader (`haus.liquid-glass.v1`)

`crates/engine/packages/native/src/shaders/liquid-glass.wgsl` is the continuous-superellipse
optical glass pass, drawn with `.samples_backdrop(true).custom_shape_alpha(true)` and pre-blurred
through `ShaderInstance::backdrop_blur(...)`. Wire id stays `haus.liquid-glass.v1` with `kgx.*` aliases (`PRESERVATION.md`).

- **Shape and normal field**: `haus_glass_shape` evaluates a continuous superellipse SDF
  (`dist`, outward edge normal), blended to circular arcs for small radii and anti-aliased over
  `1.0 / scale_factor`.
- **Snell bevel refraction and dispersion**: within the perimeter `bevelWidth` (`params[0].y`,
  default `13.28`), Snell's law (`ior` at `params[0].z`, default `1.5`, scaled by
  `refractionStrength` at `params[0].w`) gives radial refraction offsets and separate R/G/B
  `sample_backdrop` lookups stepped by `dispersion` (`params[1].x`).
- **Colour and analytical rim lighting**: Rec. 709 `saturation` (`params[1].y`), `tintColor`
  (`colors[0]`) mixed at `tintOpacity` (`params[2].z`), y-down top-left key and fill highlights
  (`specularDial`, `edgeHighlight`, `darkenedEdge`), optionally the dual-band `haus_glass_rim` +
  `haus_glass_rim_composite` (`nativeRim`, `isDark`), and `interleaved_noise` 8-bit dither.

### `ShaderInstance` uniform packing (`build_liquid_glass_instance`)

| Slot            | Field                                                 | Notes                         |
| --------------- | ----------------------------------------------------- | ----------------------------- |
| `colors[0]`     | `tintColor`                                           | Dark/light default if omitted |
| `params[0..3]`  | `cornerRadius, bevelWidth, ior, refractionStrength`   | Clamped ranges in Rust        |
| `params[4..7]`  | `dispersion, saturation, specularDial, edgeHighlight` | Spectral + highlight weights  |
| `params[8..11]` | `darkenedEdge, nativeRim, tintOpacity, isDark`        | Rim flags and tint blend      |

The DOM renderer packs the same slots for its WebGL probe and SVG filter, so one material looks
alike on both (`packages/renderers/native/test/styles/backdrop.test.ts`).

## Native motion engine and imperative motion values

`crates/engine/packages/native/src/motion.rs` and `motion_values.rs` run declarative `motion.*`
transitions and imperative `MotionValue` tracks inside the native frame loop with **no React
commits per frame**:

- **18 animatable scalars**: `width`, `height`, `opacity`, `top`, `right`, `bottom`, `left`,
  `borderRadius`, `blur`, `backdropBlur`, `x`/`translateX`, `y`/`translateY`, `scale`, `scaleX`,
  `scaleY`, `rotate`, `skewX`, `skewY`.
- **Physics and easing**: `solve_spring` evaluates closed-form underdamped, critically damped and
  overdamped oscillators (`stiffness`/`damping`/`mass` or `bounce`/`duration`) and keeps velocity
  when retargeted mid-flight; `MotionTargetValue` supports keyframe arrays with `times`,
  `repeat`/`repeatType`/`repeatDelay`, and `linear`, `ease*`, `circ*` and `back*` curves.
- **Imperative graph (`MOTION_VALUES`)**: `useMotionValue`, `useSpring` (re-anchoring
  `SpringFollow`), `useTransform` (piecewise interpolation with cycle detection), `animate` and
  `stagger` from `@kgx/react` bind through `style.motionBind` and advance in
  `tick_motion_values(now)`.

## Incremental GPU rendering, subtree replay and blur caching

The incremental pipeline avoids full-window layout and paint rebuilds, and repeated Kawase or
Gaussian blur passes, when foreground layers (modals, popovers, inputs, hover highlights) change
over a clean background:

- **Reference path (`KGX_INCREMENTAL`)**: `incremental_rendering_enabled()` /
  `set_incremental_rendering_enabled(Option<bool>)` (`kgx/src/kgx.rs`, exposed as
  `renderer.setIncrementalRendering(...)`) switch between the incremental caches and a full-render
  reference path (`TaffyLayoutEngine`, `ViewElement::cached`, `SubtreeCache`, portal hoisting,
  `BackdropBlurCache`).
- **Dirty propagation and refresh discipline**: `DirtyFlags` (`HIT_TEST | COMPOSITE | PAINT |
BACKDROP | LAYOUT | STRUCTURE`, `src/cache/dirty.rs`) classifies mutations in `RetainedTree`
  (`portal_free_revision` isolates ancestors from changes inside `<anchored>` portals;
  `layout_revision` isolates paint-only updates). Empty batches skip drawing
  (`noop_batch_count`), refreshes after frame 0 become targeted `cx.notify()` calls, and `Div`
  `clear_cross` scroll arbitration (`elements/div.rs`) consumes only the dominant wheel axis on
  single-axis scrollers so perpendicular wheel gestures bubble.
- **Portal hoisting and `O(1)` subtree replay** (`src/cache/{subtree,element}.rs`, `taffy.rs`,
  `window.rs`):
  - `<anchored>` portals are hoisted to the top level (`collect_hoisted_portals` +
    `wrap_portal_typography` in `renderer.rs`), so modals and popovers render as sibling layers
    above `BACKGROUND_LAYER_CACHE_ID`.
  - `CachedSubtreeElement` records `Window` prepaint and paint ranges
    (`Window::replay_prepaint_translated` / `Window::replay_paint_translated`), double-buffered
    `BOUNDS` (`automation.rs`) and `TextPaint` (`text/paint.rs`) slices, and unrounded Taffy
    geometry (`Window::raw_layout_geometry` / `Window::request_replayed_layout`), so a replayed
    subtree keeps bit-exact subpixel edges.
  - `SubtreeCacheKey` hashes `(portal_free_revision, sub_scroll_hash, inherited_hash, focus_hash,
portals_hash, motion_epoch, pointer_hash)` with per-subtree scroll scoping
    (`compute_scoped_scroll_hashes`): scrolling one scroller never invalidates stationary
    siblings, and unclipped subtrees inside it (`record.translatable_x` / `translatable_y`)
    translate their hitboxes, primitives and side tables in `O(1)`. `position: sticky` elements
    (Haus's `HomeCategoryDock`) are pinned in `RetainedTree::is_viewport_pinned` and, with their
    ancestors (`collect_sticky_ancestors`), kept out of interior subtree caching so
    `StickyElement::prepaint` runs on every scrolled frame. A mutation (a new image `src`, a
    crossfade, a toggle) advances `portal_free_revision` or `has_active_transition_or_load` on the
    same frame, for the affected subtree only.
- **Off-main-thread work**:
  - **Metal compositor thread** (`kgx_apple/src/metal_compositor.rs`): each `MacWindow` drives its
    `CAMetalLayer` from a `QOS_CLASS_USER_INTERACTIVE` thread (`kgx-metal-compositor`; off with
    `KGX_ASYNC_METAL=0`) with a one-slot latest-frame mailbox and pooled `Scene::clone_for_gpu`
    buffers. `next_drawable()`, instance-buffer uploads, blur-cache lookups, encoding and
    presentation leave the UI/JS thread; it drains synchronously during live resize,
    `MetalAtlas::update`, screenshots and teardown.
  - **Parallel scene sort and image decode** (`kgx/src/scene.rs`, `custom_elements/img.rs`):
    `Scene::finish()` sorts large primitive arrays (`>= 4,096`) across `std::thread::scope`, and
    `ImgElement` decodes `data:`, file and `http(s):` images on the background executor.
- **Scene digests and blur caches** (`scene.rs`, `kgx_apple`, `kgx_wgpu`):
  - `Scene::backdrop_underneath_digest_for_backdrops` / `_for_shaders` hash the lower
    `(order, PrimitiveKind)` primitives inside `effective_clip` (with `PlatformAtlas` tile
    generations; `None` over live video `PaintSurface` textures), and
    `Scene::layer_local_blur_digest` hashes translation-invariant local primitives for pure blur
    `LayerEffect`s.
  - `MetalRenderer` (`kgx_apple/src/metal_renderer.rs`) and `WgpuRenderer`
    (`kgx_wgpu/src/wgpu_renderer.rs`) keep a 32-slot LRU `BackdropBlurCache` (drawing straight to
    the drawable when every backdrop batch hits), and `MetalRenderer` adds a 48-slot
    `LayerBlurCache` for cached layer blurs without offscreen pass breaks.

## Style lowering (`@kgx/renderer-native`)

`packages/renderers/native/src/style.ts` (`styleFor`) lowers `UiStyleSpec` trees to native
`StyleDesc` props; `host.tsx` keeps hover, pressed and focus overlays:

- `TransformSpec` (`translateX/Y`, `scale`, `scaleX/Y`, `rotateDeg`, `skewXDeg/Y`, `matrix`,
  `originX/Y`) and `corners` (superellipse smoothing).
- All `shadows` (including `inset`); `MaterialIR` blur, backdrop and multi-stop linear or radial
  gradients (dropping the flat `backgroundColor` when a shader gradient applies);
  `LiquidGlassMaterial` into `LiquidGlassDesc`; custom WGSL `ShaderMaterial` passes into
  `CustomShaderDesc`.
- `ProgressiveBlur` (`packages/graphics/shaders/src/wgsl/progressive-blur.wgsl`,
  `packages/renderers/native/src/progressive-blur.tsx`): an edge backdrop-blur ramp that honours
  reduced transparency.

## Measurements from Haus (darwin arm64, Metal, `runtime_shaders`)

Taken in Haus before the extraction (Haus plan P29–P31) on an Apple M1 with `NODE_ENV=production`;
the scenarios and check scripts are Haus's. They have not been re-run from this repository.

| Benchmark / check                           | Samples | p50 (ms) | Draw (ms) | Key telemetry                                                                    |
| ------------------------------------------- | ------- | -------- | --------- | -------------------------------------------------------------------------------- |
| `compositor_liquid_glass_panel`             | 20      | 0.340    | 0.118     | `replayedElements`: 50, `taffyWrites`: 0, `backdropPasses`: 0                    |
| `native_motion_spring_transforms_0_commits` | 30      | 0.300    | 0.336     | `commits`: 0, `taffyWrites`: 0, `rssMb`: 235.38                                  |
| `synthetic_hover_120_cards_native`          | 24      | 0.844    | 0.098     | `commits`: 0, `replayedSubtrees`: 1, `taffyWrites`: 0                            |
| `scroll_long_list_1000`                     | 30      | 12.112   | 1.744     | `builtElements`: 91 / 2001, `taffyWrites`: 0                                     |
| `scroll-incremental` (Haus home, 32 steps)  | 32      | —        | 2.620     | vs `7.61 ms` full (`2.91x`), `replayedElements`: 365.2, `32/32` sticky, `0` diff |
| `incremental-rendering` (modal over home)   | diff    | —        | 0.950     | `hoverDrawMs`: 0.52 (vs `6.17 ms` full), `replayedElements`: 539, `pixelDiff`: 0 |

Not verified there: Windows DX11 FXC shader compilation and presentation; Linux hardware
Vulkan/GL presentation; Intel macOS (`x86_64`); 120 Hz ProMotion pacing; `kgx_web` WASM
presentation.
