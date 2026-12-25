# Drawing without a GPU

How KazumiGX draws when no usable GPU is there, and what it gives up to stay usable.

## Which path runs

| Machine                                | What draws                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| Windows 7 and newer (`kgx_windows`)    | D3D11. Without a GPU the adapter is WARP, which runs the same shaders on the CPU |
| Windows 95 to 7 (`kgx_windows_legacy`) | D3D9 when the driver has it, else `kgx_soft` and GDI                             |
| Linux (`kgx_linux`)                    | wgpu on a GPU, else `kgx_soft` with `wl_shm` or X11 `PutImage`                   |
| Offscreen, such as a terminal          | wgpu, also on a software driver                                                  |
| Browser                                | WebGPU, then WebGL2. There is no path without both                               |

On Linux `KGX_RENDERER=auto|gpu|cpu` overrides the choice. `gpu` also accepts software drivers such
as llvmpipe.

## `kgx_soft`

The rasterizer keeps the last frame and draws only what differs from it:

1. `tiles.rs` hashes, in paint order, what touches each tile of 32 by 32 pixels. Tiles whose hash
   is that of the frame before are left alone; the others are joined into rectangles.
2. `plan.rs` finds for each rectangle the ground its glass reads. Where the ground is wider than the
   rectangle, it is drawn aside and only the rectangle is copied into the frame. When the grounds
   add up to the frame, the whole frame is drawn instead.
3. `flush.rs` draws in bands of 32 rows, on all cores (one with the feature `serial`), and starts
   each band at the last opaque surface that covers it.
4. `cache.rs` keeps blurred grounds while what is under them stands still.

`draw_changes` returns the rectangles it drew, and the presenters hand only those to the window
system. A scene equal to the last one draws and presents nothing. Drawing in parts gives the same
bytes as drawing the whole; `tests/partial.rs` holds that for screens and for random scenes.

Limits: text is antialiased in greys, video surfaces are not drawn, and custom WGSL other than the
programs in `shaders/` falls back to a tint.

## Levels of effects

`kgx::RenderQuality` says how much a window spends on effects. Text, layout, input and accessibility
are the same at every level.

| Level      | What it leaves out                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `Full`     | nothing                                                                                                                        |
| `Balanced` | glass is frosted but bends no light; decorative shaders move ten times a second                                                |
| `Light`    | also: glass is a nearly solid surface in the color under it; shadows are at most 8 pixels soft; decorative shaders stand still |
| `Basic`    | also: no shadows, no blurred layers, and motion that is not essential stands still, as with reduced motion                     |

On a GPU the level is `Full`. When the CPU draws, the window measures once how fast the machine
blends pixels and starts at the best level its size affords. It goes down a level when 8 of 12
frames take longer than 33 ms, and tries the next one up after 240 frames in a row under 8 ms. After
every step down that wait grows fourfold, so a window does not swing between two levels.

### Holding a level

An app that wants one look on every machine holds a level. From Rust:

```rust
window.set_render_quality(Some(RenderQuality::Light)); // hold it
window.set_render_quality(None); // back to the level the window finds
```

From JavaScript, when the window opens or later:

```ts
render(<App />, { renderQuality: "light" })
renderer.setRenderQuality?.("auto")
```

`KGX_QUALITY=full|balanced|light|basic` holds a level from outside the app, for support and for
trying one out; `auto` is the default. What the app asks for goes first, `KGX_QUALITY` applies where
it asks for nothing.

Windows of tests (`TestAppContext`, `VisualTestAppContext`, the test renderer of `@kgx/react/testing`)
hold `Full`, whatever draws them and whatever `KGX_QUALITY` says, so the pictures of CI do not depend
on how busy its machine is. A test of another level asks for it as an app does. A test that takes
pictures of a real app window on a software driver has to hold a level itself.

The levels are taken out of the finished scene (`Scene::simplify`), so they apply to every renderer
and an unchanged part of the tree is still replayed as the app painted it.

## What it costs

Milliseconds for a frame of a window of 1280 by 800 with a sidebar and 28 cards, the fastest of 20 on
a busy Mac with an M-series chip and 8 threads (4 frames for the shaders), 2026-12-24:

| What changes                              | Shaders on SwiftShader | CPU rasterizer before | `kgx_soft` |
| ----------------------------------------- | ---------------------- | --------------------- | ---------- |
| A caret blinks                            | 118                    | 12.0                  | 0.06       |
| The pointer moves over a card             | 124                    | 13.7                  | 0.5        |
| The list scrolls                          | 139                    | 12.9                  | 2.0        |
| It scrolls under frosted glass            | 151                    | 15.9                  | 3.9        |
| It scrolls under liquid glass             | 143                    | 24.8                  | 9.5        |
| The pointer moves under a dialog on glass | 294                    | 17.5                  | 5.8        |

Shaders on a software driver draw the whole window for every frame, also when nothing changed. At
2560 by 1600 on the efficiency cores alone such a frame took 2.4 s, which is where windows with less
than one frame a second came from. Compare the columns, not the numbers with those of another
machine. WARP, llvmpipe and old hardware have not been measured.

`kgx_compositor/tests/clients/cpu.rs` opens real windows on Wayland and on X11 in CI, where there is no
GPU, and checks every pixel of them and that only what changed is sent.

On the four efficiency cores alone, the nearest thing to a slow machine here, scrolling the same list
takes 8.4 ms instead of 55, and 36 instead of 74 under liquid glass.

What the levels save in `kgx_soft` on the same screen, the fastest of 20 frames, in milliseconds. The
runs differ by a few milliseconds:

| What changes                              | Full | Balanced | Light | Basic |
| ----------------------------------------- | ---- | -------- | ----- | ----- |
| The list scrolls                          | 2.5  | 3.0      | 3.6   | 2.3   |
| It scrolls under frosted glass            | 4.5  | 7.6      | 3.1   | 3.2   |
| It scrolls under liquid glass             | 13.1 | 4.4      | 3.1   | 3.6   |
| The pointer moves under a dialog on glass | 6.5  | 8.4      | 0.6   | 0.8   |

Balanced helps with liquid glass only: frosted glass stays as it is, and the differences there are
noise. A program that opens a renderer and draws this screen twice has a peak memory footprint of
13.6 MB with `kgx_soft`, 14.3 MB with the CPU rasterizer before it and 51 MB with SwiftShader, and
ends after 0.06 s, about 1 s and 3 to 5 s. It is 62 KB larger than with the rasterizer before.

`cargo bench -p kgx_soft --bench frames -- [width] [height] [scale]` repeats the last column.
