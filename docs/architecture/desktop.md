<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# The desktop of YuzuOS: windows, spaces and materials

Three packages, each usable without the next:

| Package        | Knows                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `@kgx/spaces`  | the state of windows, desktops and screens, as pure functions; the port to a compositor; a stand-in for one (`./fake`)          |
| `@kgx/desktop` | the shell: `DesktopShell` over `DesktopPorts`, and `Desktop`, which draws it from `@kgx/ui` and `@kgx/shell`; mocks (`./mocks`) |
| `apps/yuzuos`  | the ports of a real system: the compositor of KGX and services over D-Bus                                                       |

The Studio runs `Desktop` over the mocks, so the shell seen there is the shell itself. A window of
the shell shows `ports.windows.content(id)`: `<ClientWindow>` on a real system, a component of the
kit in the Studio.

## Materials under windows

A program on Wayland cannot see what is behind its window, so it cannot draw glass there. It leaves
that part transparent and says where it is; the compositor and the shell do the rest:

1. The program sends a region by `ext-background-effect-v1`, or by `org_kde_kwin_blur` as KDE
   programs and KGX itself do. `kgx_compositor` keeps it with the surface, commit by commit, and
   makes one box of the strips that toolkits build round corners of.
2. The window has it in its state as `backdrop`: places only, no radius and no colour.
3. The shell puts a KGX material there, below the pixels of the client. It is `LiquidGlassMaterial`
   (`haus.liquid-glass.v1`), a vibrancy (`BackdropMaterial`) or a colour, as the person wishes.
   Vibrancy is the default. The focused window samples the live scene. An inactive window uses
   an opaque gradient tinted by the wallpaper of its space, so it needs no backdrop pass.
   Disabling wallpaper tint keeps the two theme colours. Explicit glass stays live.

The material is the same data on each renderer. The engine draws it with `liquid-glass.wgsl` and
samples the scene, which has the windows of other clients in it; a browser uses its own path for the
same shader id. With reduced transparency it is a colour.

The shell passes `strength` to the theme as `glassStrength`. The GNOME recipes describe a
four-sigma span. `shellGlassControls` divides that span by four once, before the renderer scales
logical points to physical pixels. At 25% the dock and app switcher use sigma 3.22356 and a
backing opacity of 0.31629. At 0%, 50% and 100% the sigmas are 0.7, 6.91373 and 16.
The app-icon recipe has its own fixed strength. The `perimeter` uniform changes the optical
profile in the CPU and WGSL paths. `GlassRim` supplies the highlight above the dock. Enabling
the shader rim there would light the edge twice. Popups use the same flat Vibrancy material
as the window setting. The slider and switch lenses have separate optics.

Windows take a little of the colour of the wallpaper through `windowTint`, which `KgxUiThemeScope`
takes like the provider does. That is for what KGX draws: a program with a toolkit of its own keeps
its colours.

## The programs of the shell

Files, Notes, Calendar, Photos, Clock, Calculator and Settings are components in
`@kgx/desktop/programs`. They know a `ProgramWindow` and data, never the shell:

- in the Studio they draw in the page, inside the windows of the mock system;
- on Linux each is a program of its own, with a process, a KGX window and an app id. The shell
  starts them as it starts any other program. One that breaks takes nothing with it.

Calculator, Calendar, Clock, Photos and Settings are **bundles** (ADR 0011). Each has a folder in
`apps/yuzuos/programs` with `Yuzu.toml` and `main.tsx`, and `pnpm --dir apps/yuzuos build:programs`
makes `Name.app` of it:

- `yuzu-host Name.app [files…]` runs one. React, KGX and the parts of the shell are those of the
  host, one copy in a process; the rest is built into the bundle. A bundle that asks for another
  module is refused.
- The shell gives the process a token and listens at `$XDG_RUNTIME_DIR/yuzu/shell.sock`. Settings,
  menus, the badge, progress, messages and "open these files" go there; `@kgx/yuzu-host/node` has
  both ends. A program outlives its shell and shows itself to the next one.
- `desktop` and `ipc` in the manifest are checked by the shell. This is no sandbox: a process of the
  person can do what the person can.
- With `single` a second start brings the running process to the front.
- A process of a small program takes 110 to 120 MB (macOS, a window that is not on a screen).

The events of the calendar are in `<data>/yuzuos/calendar/calendar.db` (`@kgx/yuzu-data`), as the
notes are in theirs. Its program writes them; the shell opens the same file only for reading and rings
the alarms, so they do not wait for the program. A repeated event is one row with its rule in the words
of calendar files (RFC 5545); its single times are counted when they are shown
(`programs/calendar/time`), on the wall of the zone of the event.

A program with `many` in its manifest opens its windows itself (`windows.open` of `ProgramContext`), and
`open` asks it for the first one too: Files and Terminal do so, each in one process. With `stays` it runs
on without a window. What the shell asks of a program that only begins to start waits until it is there.
Files of the person come as `host.fs` to a program that asks for `files`.

The shell draws the title bars of these windows, because KGX cannot ask the compositor for a window
without one yet. `settingsOf` checks every field of a change that a program asks for.

**Files is the program of the desktop.** The shell starts it with the session,
without a window (`--wait`), and again when it ends. It has the first place in the dock, no Quit,
and the menu bar when nothing else is in front. Other shells name such a program in
`AppsPort.desktopApp`.

A program without a window (`Terminal=true`) runs in the terminal of `$TERMINAL`, or in ours: the shell
opens it with a folder, `--` and the command.

## Accent and caret

One accent and one caret serve the shell and its programs. The settings change them, and `Themed`
gives them to a program, in a page and in a process of its own.

- `accentForeground` is the colour of what lies on the accent. It is white, and dark on yellow; the
  settings can fix it. The thumb of a switch is white on every colour that is not almost white.
- The named colours lean to the wallpaper of the desktop in front (`tintColors`, which the settings
  can turn off): `leanTo` turns the hue by 11° at most and keeps how saturated and bright it is, so that red stays
  red. The accents, the tags, the calendars and the buttons of windows all take these tokens, and
  other programs get the same accent through the portal.
- The buttons of windows have no colours of their own. `paintLight` makes the gradients, the edge,
  the glow and the signs of the glass, flat and aqua looks from `hueRed`, `hueAmber` and `hueGreen`.
- The caret grows with the letters beside it (`fit: 'text'`): 14 points give the width that was
  set, 28 points give twice that. `fit: 'line'` keeps the width and takes the height of the line.
- Settings and open windows are saved in the store of the shell, in a page as well.

## Icons in layers

An icon of these programs is data (`LayeredIcon` of `@kgx/icons`): a ground and groups of paths,
each with a colour for the light and the dark theme and a brightness for the themes without colours.
`renderLayeredIcon` draws every theme from the same shapes, with light on the edges and shadows by
group, so no theme is a filter over a finished picture. Third-party desktop IDs first try a private local overlay in
Clear and Tinted modes. Missing variants go through the existing picture engine.

The optional importer takes an existing export from the owner's GNOME icon utility.
Use `bun --conditions=development apps/yuzuos/build/variants.ts <export-directory>` for an
export with 512 px Clear and neutral Tinted (#808080) foregrounds. The importer checks a
third-party allowlist, the authored stack type, dimensions and foreground coverage. It writes
192 px overlays to `apps/yuzuos/.cache/icons/`, outside version control. Tinted images
store coverage for the icon engine to apply the current accent. The cache contains local
application artwork. Keep it out of distributable packages.

A clear icon has only a breath of a ground: `AppIcon` puts `LiquidGlassMaterial` below it, which bends
what is behind the icon. What a picture cannot show is drawn above it: the hands of the clock and
the day of the calendar. The hands of a large dial are one endless rotation each, so they glide without
a render; once a second a timer only compares the clocks and starts them anew after sleep or a
changed time. Small dials move in steps too small to see (below).

The light on the edge of an icon is `GlassRim`, a quarter as strong as on glass. In the dark, gray
plates take on a tenth of the colour of the wallpaper and gray parts half of that, when windows are
tinted. Icons of other programs keep their colours.

## What a frame costs

In the engine each part with a scale, a turn or an opacity of its own is a layer, and a layer is two
more passes over the whole screen. At rest the shell has almost none, and draws only what changes:

- The tiles of the dock are laid out large only while the pointer is over it. Scaled down at rest,
  ten tiles made twenty passes a frame. Glass in a scaled tile reads the frame where the tile is
  shown (`Scene::layer_views`), on wgpu and Metal; DirectX still reads it where it was laid out.
- The hands of a small dial move 16 times a second, each time by less than an eighth of a point, so
  they flow and the screen is not drawn 60 times a second for them. Large dials have an animation.
- A window in the hand is taken along by a motion layer (`mover` of `WindowFrame`). A step of the
  pointer changes the state and one transform; React renders nothing until the window is dropped,
  changes its size or shows what it will fill (`moves.test.tsx`).
- On the DOM a glass is an SVG filter whose pictures are compiled for one size, which takes
  milliseconds. One that changes its size, such as the tray of the dock, gets the filter of a near
  size stretched, off by a thirtieth at most, and its own when it has been still for 140 ms.
- Icons in layers have their shadows and edge light as shapes and masks. The engine draws SVG on the
  CPU, where the blur filters of the first version took 13 s for the icons of one dock.

`desktop.html` of the Studio is the shell on a page of its own, drawn by the engine through
WebAssembly. While it is worked on, `?renderer=dom` in the address draws it with the elements of the
browser, to compare the two.

## Why a tree of splits

A tiled desktop is a binary tree: each inner node halves its area at a ratio, each leaf is a window.
Rows, columns and quarters are such trees, a drag at a split changes one number, and only the two
sides of that split move. A full-screen space with two programs (Split View) is the same tree with
two leaves, so it needs no second model. Columns that scroll were the alternative; they have no
place for quarters and need a way to see what is off the screen.

Tiling is off by default and belongs to a desktop. Each window keeps its own place and gets it back.

## Behaviour

What the desktop has to do, and what tests it. The sizes and times are those the owner measured.
Super is the main modifier and Ctrl-Super the one for windows; all keys can be changed.
"Unconfirmed" marks what was not measured: the value is our choice.

| Action                                  | Wanted                                               | Here                                         | Test                             |
| --------------------------------------- | ---------------------------------------------------- | -------------------------------------------- | -------------------------------- |
| Close the last window                   | the program goes on                                  | the same; its dot stays in the dock          | `shell.test`, `windows.test`     |
| Press a window                          | it alone comes to the front                          | the same                                     | `windows.test`                   |
| Press a program in the dock, Cmd-Tab    | all its windows come to the front                    | the same                                     | `windows.test`                   |
| Go to a program on another desktop      | its desktop comes                                    | the same; a setting turns it off             | `spaces.test`                    |
| Cmd-Tab                                 | by program, chosen on release                        | the same; windows of the chosen one below    | `shell.test`                     |
| Cmd-`                                   | next window of the program                           | the same                                     | `windows.test`                   |
| Files                                   | always runs, no Quit, owns the desktop               | the same                                     | `settings.test`, `programs.test` |
| Press the wallpaper                     | windows go aside, Files is in front                  | the same                                     | `settings.test`                  |
| Go to a desktop without windows         | unconfirmed                                          | Files is in front, as it owns the desktop    | `settings.test`                  |
| Minimise                                | into the dock, out of Cmd-Tab                        | the same                                     | `windows.test`, `walk.test`      |
| Green button                            | full screen; its menu has the layouts                | the same                                     | `overlay.test` of `@kgx/shell`   |
| Drag to an edge, a corner, the top      | half, quarter, fill, with a preview                  | the same; how near is unconfirmed            | `windows.test`, `walk.test`      |
| Drag an arranged window away            | it gets its size back under the pointer              | the same                                     | `windows.test`                   |
| Margin of arranged windows              | on by default                                        | 8 points, a setting; the size is unconfirmed | `windows.test`                   |
| Drag the side between arranged windows  | unconfirmed                                          | both follow                                  | `windows.test`                   |
| Rest a window at the side               | the next desktop comes                               | after 0.9 s; the time is unconfirmed         | `shell.test`                     |
| Desktops                                | up to 16; windows of a removed one move beside       | the same                                     | `spaces.test`                    |
| Ctrl-Left, Ctrl-Right, swipe            | the desktop beside, following the fingers            | the same                                     | `walk.test` (keys)               |
| Full screen                             | a space of its own beside the desktop                | the same                                     | `spaces.test`                    |
| Split View                              | divider moves; when one leaves, the other stays full | the same                                     | `spaces.test`                    |
| Mission Control                         | live windows, a strip of spaces, drag between them   | the same, and typing finds a window          | `walk.test`, `geometry.test`     |
| App Exposé                              | windows of one program                               | the same                                     | `geometry.test`                  |
| Show desktop                            | windows go to the sides                              | the same                                     | not tested                       |
| A screen goes and comes back            | its desktops move and return                         | the same                                     | `spaces.test`                    |
| Desktops of each screen                 | separate, a setting                                  | the same                                     | `spaces.test`                    |
| A new session                           | programs open again with their windows               | the same, and their places                   | `shell.test`, `spaces.test`      |
| Tiling mode, renamed desktops, own keys | not there                                            | there, off by default                        | `windows.test`, `spaces.test`    |

While a window is in the hand, only that window follows each step of the pointer. `DesktopShell`
keeps a second, calm state (`calm()`) for everything else; it changes when more than the place of
that window does. Components read it through `useShellState`, the window itself through
`useLiveWindow`.

A desktop that is not seen costs nothing: its windows are not in the tree at all.

## Continuous gestures and window placement

The Wayland client reports a three-or-more-finger contact to the active compositor session.
A browser sends touch contacts through the mock compositor. A contact supplies a begin event,
incremental swipe offsets or an absolute pinch scale, and an end or cancel event.
`Travel` locks the axis after the initial movement. Window transforms follow the contact
through motion layer handles. Only the start and the final choice change desktop state.
A spring completes or reverses the transition after release. A pause during an explicit
contact never commits it. Wheel events without a release phase use a short inactivity timer.

The window manager applies the destination rectangle once. The drawing layer maps it back
to the last visible rectangle and animates to identity. A live drag follows the pointer
directly. The edge preview uses the same pixel rounding and client limits as the drop.

## Several displays

The compositor draws into one window, and its screens are parts of that window. `Compositor.placeScreens`
says where they lie; the compositor then offers a `wl_output` for each, tells every surface which of
them it is on, keeps menus on the one they open on, and lets a program fill the one its window is on or
the one it asks for. All of them have the scale of the window: a display with fewer pixels gets a
picture that the host makes smaller.

A window covers real displays only when its host allows that. `apps/yuzuos` knows one host that does,
Sway: over its socket it asks for `fullscreen enable global`, reads the displays, and moves, scales and
turns them (`src/services/displays`). What the person chose is kept by maker, model and number in
`displays.json` and applied when that display comes back. The shell offers this as `org.yuzuos.Displays`
on the session bus, which Settings uses. On any other host, or with `--nested`, there is one screen of
the size of the window and no such port, so the page has nothing to arrange.

Not there: mirroring, which Sway does not have, displays that are switched off, and displays without a
host (DRM/KMS), as ADR 0010 plans them.

## Linux verification handoff

Run only inside the owner's isolated test session. Keep the host desktop, existing processes,
system packages, accounts, SSH settings and host preferences untouched. Never send power
or logind operations to the host. Use the owner's connection instructions separately.

1. Build the affected TS packages in dependency order and sync the edited sources and their
   `dist/` trees into the test checkout. Transfer the ignored `apps/yuzuos/.cache/icons/`
   separately for this private test. Verify that the checkout has 60 PNGs for 15 applications.
   A checkout without the cache should still generate icons.
2. Rebuild `kgx-native.linux-x64-gnu.node` from `crates/engine/packages/native` with features
   `napi-binding,syntect-onig,default-net,screenshots,compositor`. Use the existing project
   toolchain and the installed dependencies. Check the build log before starting a session.
3. Use a fresh temporary directory with a private mode-0700 runtime directory. Start headless
   Sway at 1440×900 under `env -i`, separate HOME, XDG config/data/cache/state/runtime directories,
   `WLR_BACKENDS=headless` and `dbus-run-session`. Leave renderer selection automatic.
   Start `bun apps/yuzuos/src/main.tsx --nested` on the Sway socket. Run GTK 3, GTK 4 and
   Firefox with a disposable profile on the inner socket. Capture the outer output with
   `grim -o HEADLESS-1`. Never connect any test client to the host's Wayland socket.
4. Save captures at rest and halfway through each gesture along with output scale, input
   source, application IDs and logs. Physical touchpad delivery needs an isolated compositor
   forwarding pointer gestures. Headless Sway alone cannot establish that. Session locking
   needs a separate disposable VM supporting ext-session-lock-v1 and private logind/PAM.
5. Stop only processes started by this run. Verify the original GNOME Shell PID and start
   time against the pre-run snapshot with `ps -eo pid,user,lstart,comm | grep gnome-shell`.

| Exercise                                                                                  | Expected result                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Move a contrasting window behind the dock, compare 0%, 25%, 50% and 100% at scale 1 and 2 | Blur and backing follow the reference curve. A single highlight tracks the edge. Menus remain flat with Vibrancy.                         |
| Clear and Tinted, both themes, two accents                                                | Firefox, Chrome and Spotify show their own foreground. Missing or empty exports fall back. System apps retain their existing art.         |
| Hold Super and press Tab, Shift-Tab, arrows, Escape or release Super over a client        | Selection moves before release. Escape preserves focus. Release restores a minimized selection. Ordinary arrow keys return to the client. |
| Swipe up, down, left and right with three fingers                                         | Overview, current-app windows and adjacent desktops follow the fingers. Reverse midway, pause, cancel and repeat.                         |
| Pinch inward and spread with three or more fingers                                        | Launchpad and windows follow the gesture together. A two-finger pinch remains available to the application.                               |
| Drag to edges and corners, then try the modifier grid and restore                         | Preview matches the drop including client minimum size. Resizing stays live. Repeated rearrangements start from the visible frame.        |
| Enable reduced motion and reduced transparency                                            | No spring on release or placement. Solid backgrounds replace transparency.                                                                |
