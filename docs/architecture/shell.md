# Application menu, tray and power

`@kgx/app` exposes three OS shell services on `AppHost`: `applicationMenu`, `tray` and `power`.
Like every service they report `support` and throw `UnsupportedError` when unsupported.

## Decisions

- **Context menus are drawn, not native.** `@kgx/ui`'s `ContextMenu` renders the same menu on
  every engine, so `AppHost` has no context-menu service. `@kgx/platform-desktop` keeps its AppKit
  popup for existing callers only (owner, 2026-12-11).
- **The application menu is native where the OS has one.** macOS shows it in the menu bar;
  Electron on Windows and Linux shows it at the top of the window, and in the global menu on
  Linux desktops that export one. The native engine will do the same (K9.2d2b): AppKit on macOS,
  the global menu where a Linux desktop has a registrar, otherwise drawn at the top of the window.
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

| Engine        | applicationMenu        | tray      | power                |
| ------------- | ---------------------- | --------- | -------------------- |
| Electron      | supported              | supported | supported            |
| Native engine | standard menu only yet | not yet   | not yet              |
| Web           | none in a page         | none      | not exposed to pages |
| Mobile        | no menu bar            | no tray   | not wired yet        |

## Evidence (2026-12-11)

- Unit tests: validation, every Electron service on fakes through the bridge; four mutations
  (power mapping, tray reuse, role check, power cleanup) each fail a test.
- `pnpm --filter @kgx/app check:electron`, Electron 44 on macOS: the application menu is read back
  from `Menu.getApplicationMenu()` with its accelerator and its item reaches the renderer; a tray
  icon from canvas-made PNG bytes takes a template image and its menu item reaches the renderer; a
  lock event emitted on Electron's `powerMonitor` reaches the renderer. Menu clicks go through
  Electron's own `MenuItem.click`, not a pointer.

NOT VERIFIED: Electron on Windows and Linux (window menu bar, Linux global menu, tray hosts),
real sleep, lock and power-source changes, a pointer opening the tray menu.
