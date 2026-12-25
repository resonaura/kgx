<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# ADR 0010 — A desktop shell and compositor written with KGX

Status: **proposed** (Phase 10).

## Context

The owner (2026-12-23) wants to write a desktop shell with KGX, and later a distribution on it. KGX
has to draw at the level of windows: place the windows of other programs, run its own shaders over
them, and do so for Wayland programs and for X11 programs through XWayland.

The program that does this is a **Wayland compositor**. It is the display server: programs hand it
buffers with their pixels, and it owns the screens, the input devices and the picture of the whole
desktop. A shell that is only a client of another compositor cannot do this: it draws panels, and
never gets to touch the pixels or the places of other windows.

### What KGX has today

| Part                                                | State                                                         |
| --------------------------------------------------- | ------------------------------------------------------------- |
| Wayland and X11 **client**                          | `kgx_linux`; windows, input, clipboard, popups                |
| Panels, docks and wallpaper on another compositor   | `wlr-layer-shell` through the `layerShell` window option      |
| A foreign GPU texture inside a scene                | `PaintSurface` in `kgx_wgpu`, Linux and FreeBSD               |
| Blur, glass and custom shaders over what lies below | backdrop passes in `kgx_wgpu`; they already read surfaces     |
| Springs and gestures without a React commit         | the native motion engine                                      |
| Rendering without a window                          | `WgpuRenderer::new_offscreen`                                 |
| Wayland **server**                                  | `kgx_compositor`, headless and nested (K10.2, K10.3)          |
| Screens, input devices, session                     | none                                                          |
| Import of a client's dma-buf                        | `kgx_compositor` on the device of `kgx_wgpu`, one plane       |
| Rounded corners, opacity and transforms of surfaces | `PaintSurface` and `client_window`, Linux and FreeBSD (K10.1) |

## Decision

### 1. A window is an element

The windows of programs become elements of the KGX scene, not a layer under it. The shell is a
React tree like any other app:

```tsx
<Desktop>
  <Wallpaper />
  {windows.map((window) => (
    <ClientWindow key={window.id} window={window} style={{ corners: corners(16), shadows }} />
  ))}
  <Panel />
</Desktop>
```

`ClientWindow` takes what a `Box` takes: corners, shadows, opacity, transforms, motion, masks and
shader materials. So an overview, a glass panel over a playing video or a window that folds away in
a shader need no API of their own.

### 2. Two ways to run a shell, one set of components

- **On another compositor** (`kgx.shell.layer`): panels, a dock, a launcher and notifications over
  `wlr-layer-shell`. It works now on compositors with that protocol (Hyprland, Sway, KDE Plasma);
  GNOME does not have it. No windows of others, no effects on them.
- **Its own compositor** (`kgx.shell.session`): everything in this document.

A panel written for the first runs unchanged in the second.

### 3. Smithay for the protocols, KGX for the picture

A new crate, `crates/engine/runtime/crates/kgx_compositor`, is a `kgx::Platform` like `kgx_linux`.
It builds on [Smithay](https://github.com/Smithay/smithay) (Rust, MIT, 0.7.1 when this was
written) for the Wayland protocols, DRM/KMS and GBM, libinput, libseat, udev and the XWayland
window manager. Smithay is a set of parts, not a finished compositor, and does not insist on its
own renderer. `kgx_wgpu` draws, so the desktop has the same shaders, glass and motion as an app.

Not chosen:

- **wlroots**: C, with an unstable ABI and a scene graph of its own that KGX's would have to fight.
- **A plugin of an existing compositor** (Hyprland, KWin): tied to its releases and to its picture.
- **The protocols from scratch**: years of work, and nothing in it that is KGX's.

### 4. The path of a frame

1. A program commits a buffer. A dma-buf becomes a Vulkan image and then a `wgpu::Texture` without
   a copy; a shared-memory buffer is uploaded, only where it was damaged.
2. The commit marks the elements of that window dirty. No React commit takes place.
3. `kgx_wgpu` draws the scene into a GBM buffer; KMS shows it at the next vertical blank.
4. The programs that are visible get their frame callbacks.

wgpu-hal 29 turns on `VK_EXT_external_memory_dma_buf` where the driver has it, and can wrap a
`VkImage`. It does not ask for `VK_EXT_image_drm_format_modifier`, which the import of tiled
buffers needs, so `kgx_wgpu` opens the Vulkan device itself on Linux and hands it to wgpu.

A fullscreen window without effects goes straight to the screen (direct scanout), and the pointer
is on its own hardware plane. Without these two, games and battery life suffer.

### 5. JavaScript decides, Rust keeps the desktop alive

A crash or a pause of the shell's JavaScript must not take down the programs of the user.

- Rust owns the clients, the focus, the input and the frame loop. A pointer moves, a window follows
  a drag and a program draws while JavaScript is busy.
- JavaScript owns policy: where windows go, what a shortcut does, what the desktop looks like.
- When the JavaScript side dies, Rust keeps the last places of all windows, shows them without
  decoration and starts the shell again. The shell reads the windows back from Rust.
- One shortcut that always works leaves the session. It is handled in Rust.

### 6. X11

XWayland runs without a root window of its own (`rootless`). The shell starts it; starting it only
when the first X11 program connects is open. Smithay's X11 window manager turns its windows into the
same `ClientWindow`. A shell can tell them apart by `window.kind`, and never has to. KGX does not
become a window manager for a bare X server: XWayland covers the programs, and Xorg is on its way
out.

### 7. What a program may ask for

A program on Wayland cannot see other windows or read their input. KGX keeps it that way:

- capture of the screen, global shortcuts and remote input go only through the portal, which asks
  the user (`xdg-desktop-portal` with a backend of KGX);
- the lock screen is `ext-session-lock`: when it dies, the screens stay locked;
- privileged protocols (layer shell, capture, virtual keyboard) are refused to sandboxed programs
  through `security-context`.

### 8. Working on it without a spare machine

- **Nested**: the desktop runs in a window of the present one. It is a window of `kgx_linux`, so the
  shell is an app like any other, and the same elements show the clients.
- **Headless**: no screen and no input device, a software Vulkan driver; tests start real clients
  against it and compare pictures. This is what CI runs.
- **Session**: a TTY or an entry in the login screen.

## Packages

- `kgx_compositor` (crate): the platform described above.
- `@kgx/compositor`: `createCompositor` and `<ClientWindow>` over the engine. Windows, desktops and
  screens as a model are `@kgx/spaces`, so that the shell and its mocks share them.
- `@kgx/shell` and `@kgx/desktop`: the parts of a shell, and the shell of YuzuOS over ports.
- `apps/yuzuos`: that shell on the compositor, with the services of Linux. Its own programs are
  separate processes with desktop entries, like those of anyone else (owner, 2026-12-24).
- `kgx create --template shell`: a small shell with a panel, a launcher and an overview. It is the
  first consumer; a package without one is not added.

## The distribution

It comes after the shell is a daily driver, in a repository of its own, and has parts that are not
KGX's: a login screen (`greetd` with a KGX greeter), the services a desktop needs (PipeWire,
NetworkManager, BlueZ, UPower, polkit agent, secrets), settings, updates and an installer. The base
(an image built from an existing distribution, or packages) is the owner's decision and is open.

## Risks

- NVIDIA: needs explicit sync (`linux-drm-syncobj`). Without it, windows flicker.
- Memory of the shared Node or Bun process: a compositor runs for weeks. Leaks that an app never
  shows matter here.
- Effects over a playing video read a new frame each time, so the blur is computed on each one.
- Colour management and HDR are young in Wayland. They are not in the first version.
- The headless and the nested form have run, on a software Vulkan driver in CI (K10.2, K10.3), and
  XWayland in them (K10.6). The rest of this document is a plan, not evidence.
