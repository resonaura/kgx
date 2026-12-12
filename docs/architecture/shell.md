# Application menu, tray and power

`@kgx/app` exposes three OS shell services on `AppHost`: `applicationMenu`, `tray` and `power`.
Like every service they report `support` and throw `UnsupportedError` when unsupported.

## Decisions

- **Context menus are drawn, not native.** `@kgx/ui`'s `ContextMenu` renders the same menu on
  every engine, so `AppHost` has no context-menu service. `@kgx/platform-desktop` keeps its AppKit
  popup for existing callers only (owner, 2026-12-11).
- **The application menu is native where the OS has one.** macOS shows it in the menu bar;
  Electron on Windows and Linux shows it at the top of the window, and in the global menu on
  Linux desktops that export one. The native engine fills the macOS menu bar; on Windows and Linux
  it will draw the menu at the top of the window, and use the global menu where a Linux desktop
  has a registrar (K9.2d2b2, K9.2d2b3).
- **Menus are data.** An entry is an item (`id`, `label`, `enabled`, and in the application menu
  an `accelerator`), a separator, a submenu or, in the application menu only, a standard role
  (`appMenu`, `editMenu`, `quit`, `copy`…). Choices come back as ids through `onSelect`; no
  callback crosses the process boundary.

## Validation

`parseAppMenu`, `parseMenu` and `parseTrayOptions` run in Electron's main process on everything a
renderer sends, and again inside the services for main-process callers:

- only the declared keys; unknown keys, roles or types throw `Invalid menu.`/`Invalid tray.`;
- text from 1 to 120 characters, at most 64 entries a level and four levels;
- accelerators of letters, digits, `+` and punctuation, at most 64 characters;
- a tray icon of 1 byte to 1 MiB, decoded by Electron (a non-image is refused).

## Electron

`createElectronMainHost({ electron: { Menu, Tray, nativeImage, powerMonitor, … } })` enables the
services; any of them missing leaves that service unsupported with the name of the missing API.
One tray icon per host: `set` updates it in place, `remove` and `dispose` destroy it.
`powerMonitor` listeners are added on the first `onChange` and removed on `dispose`. The bridge
forwards menu choices, tray clicks and power events to the renderer.

## Other engines

| Engine        | applicationMenu | tray      | power                |
| ------------- | --------------- | --------- | -------------------- |
| Electron      | supported       | supported | supported            |
| Native engine | macOS menu bar  | not yet   | not yet              |
| Web           | none in a page  | none      | not exposed to pages |
| Mobile        | no menu bar     | no tray   | not wired yet        |

## Native engine (macOS)

`@kgx/app` sends the validated menu as JSON to `KazumiGXRenderer.setApplicationMenu`
(`crates/engine/packages/native/src/menu_bar/`), which checks it again and builds `kgx` menus:

- an item becomes a `MenuChoice { id }` action; its accelerator becomes a key binding, which is
  where the engine reads the key equivalent from. Replacing the menu removes the old bindings;
- a disabled item gets an action nothing handles: AppKit validates every item, and the engine
  enables any action that has a handler, whatever the item's `disabled` flag says;
- roles map to the engine's own actions (Quit, Hide, Minimize…), About and Bring All to Front to
  AppKit. Edit roles carry no key equivalent, which would take cmd-c from the window before text
  selection and inputs see it; chosen from the menu, they type the shortcut into the active
  window. So the Edit menu shows no shortcuts;
- macOS appends AutoFill, Start Dictation and Emoji & Symbols (with hidden alternates) to a menu
  named Edit, and the window list to the one named Window: a relabelled Window menu loses it.

`onApplicationMenu` delivers the ids. A `@kgx/native` build without these methods reports the
service unsupported.

## Linux global menu bars

`@kgx/platform-desktop` carries a small D-Bus client (`src/dbus/`: EXTERNAL login, the wire
format, calls, signals, exported objects) and `openSystemMenuBar`. That serves the menu as
Canonical DBusMenu (`com.canonical.dbusmenu`, version 3) and registers it with
`com.canonical.AppMenu.Registrar`, which GNOME Shell extensions such as YuzuOS, KDE Plasma and
vala-panel read. It runs in a Node process, so Electron's main process and the native engine's
process share it (wiring: K9.2d2b3b, K9.2d2b3c):

- the window id is the X11 id where there is one; on native Wayland it is
  `processMenuWindowId()`, above every X11 id and one per process, which registrars match to the
  window by the registering connection's process (YuzuOS does);
- a registrar that leaves takes the registration along: the menu bar reports `shown` false and
  registers again with the next one. While `shown`, the window need not draw its own menu bar;
- ids are never reused across menus, so a click on an item of an older menu reaches nothing, and
  items inside a disabled submenu cannot be chosen.

Electron (`desktop: await import('@kgx/platform-desktop')` in `createElectronMainHost`) serves the
menu Electron built: an item chosen in the global menu bar runs through `MenuItem.click`, so roles
act on the host window as they do in Electron's own bar, with the shortcuts Electron binds on
Linux. Electron exports its menu itself only for X11 windows with libdbusmenu-glib installed;
registering for the process leaves that X11 registration to it. Without a session bus the window
keeps its menu and the adapter warns once. The window still draws its own menu bar: hiding it
while a global menu bar shows the menu waits for a check with YuzuOS (K9.2d2b3d).

## Evidence (2026-12-11)

- Unit tests: validation, every Electron service on fakes through the bridge; four mutations
  (power mapping, tray reuse, role check, power cleanup) each fail a test.
- `pnpm --filter @kgx/app check:electron`, Electron 44 on macOS: the application menu is read back
  from `Menu.getApplicationMenu()` with its accelerator and its item reaches the renderer; a tray
  icon from canvas-made PNG bytes takes a template image and its menu item reaches the renderer; a
  lock event emitted on Electron's `powerMonitor` reaches the renderer. Menu clicks go through
  Electron's own `MenuItem.click`, not a pointer.

- `pnpm --filter @kgx/app check:native`, a real engine window on macOS: the menu bar read back
  from AppKit holds the roles and items given, the accelerator as key equivalent, a greyed item
  without its shortcut and a greyed submenu; an item chosen with AppKit's
  `performActionForItemAtIndex:` reaches JavaScript by its id; a replaced menu drops the old one.
  The engine was built locally with `kgx_platform/runtime_shaders` (no Metal compiler here).

- D-Bus: the Hello call matches bytes laid out by hand from the specification; a big-endian
  message decodes; the connection, the exporter and registrar handover run against a stand-in bus
  on a Unix socket. CI's Linux job runs `test/dbus/session.test.ts` under `dbus-run-session`:
  GLib's `gdbus` reads the layout, clicks items and introspects; registrars come and go.

- YuzuOS, on the owner's GNOME 51.1 laptop, in a private headless GNOME Shell with its own HOME,
  XDG directories and bus (as YuzuOS's `smoke-global-menu.py` does), never the desktop: a Node
  process with a real GTK window on Wayland and this exporter. YuzuOS matched the menu to the
  window by process id, showed File and a greyed Closed heading, New Window with its shortcut,
  `Save_As` with its underscore, a separator and a greyed item; choosing New Window there reached
  the exporter. The shell's own St/Gjs warnings in that headless profile appeared before the
  process started.

NOT VERIFIED: a pointer or a shortcut choosing a native item; Plasma or vala-panel showing the
exported menu; an Electron app itself in YuzuOS (the laptop has no Electron); Electron on Windows and Linux (window menu bar, Linux global menu, tray hosts),
real sleep, lock and power-source changes, a pointer opening the tray menu.
