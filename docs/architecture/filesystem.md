<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# YuzuOS System Configuration and Asset Filesystem

YuzuOS follows the **XDG Base Directory Specification** on Linux while adopting the domain clarity
and separation of concerns of macOS (`~/Library/Preferences`, `/System/Library/Desktop Pictures`,
`~/Library/Saved Application State`, `~/Library/Caches`). The same layout is mirrored inside the
Studio virtual filesystem so both Linux installations and browser sessions expose one coherent model.

## Directory hierarchy

| Purpose                         | Linux XDG path                                                        | macOS analogue                            | Contents                                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| **System defaults (read-only)** | `/etc/xdg/yuzuos/` (`$XDG_CONFIG_DIRS/yuzuos/`)                       | `/Library/Preferences/`                   | Distro or administrator defaults (`appearance.json`, `wallpaper.json`, `desktop.json`).                                             |
| **User declarative settings**   | `~/.config/yuzuos/` (`$XDG_CONFIG_HOME/yuzuos/`)                      | `~/Library/Preferences/com.apple.*.plist` | Human-readable, dotfile-friendly JSON split by domain: `appearance.json`, `wallpaper.json`, `desktop.json`.                         |
| **Session & ephemeral state**   | `~/.local/state/yuzuos/` (`$XDG_STATE_HOME/yuzuos/`)                  | `~/Library/Saved Application State/`      | `session.json` (open windows & virtual spaces), `programs.json`, `files.json`, `trusted.json`, `search/{habits,timers,rates}.json`. |
| **System immutable assets**     | `/usr/share/yuzuos/wallpapers/` (`$XDG_DATA_DIRS/yuzuos/wallpapers/`) | `/System/Library/Desktop Pictures/`       | Bundled multi-variant wallpaper packs (such as `glide/`), plus distro `/usr/share/backgrounds/`.                                    |
| **User assets & databases**     | `~/.local/share/yuzuos/` (`$XDG_DATA_HOME/yuzuos/`)                   | `~/Library/Application Support/`          | `wallpapers/` (installed packs and imported photos in `wallpapers/user/`), `calendar/calendar.db`, `notes/notes.db`.                |
| **Personal pictures library**   | `~/Pictures/Wallpapers/` (`$XDG_PICTURES_DIR/Wallpapers`)             | `~/Pictures/`                             | Automatically scanned for user desktop photos alongside `~/.local/share/yuzuos/wallpapers/`.                                        |
| **Regenerable caches**          | `~/.cache/yuzuos/` (`$XDG_CACHE_HOME/yuzuos/`)                        | `~/Library/Caches/`                       | `icons/`, `wallpapers/` (decoded thumbnails), `files.db` (search index).                                                            |
| **Runtime IPC sockets**         | `$XDG_RUNTIME_DIR/yuzu/`                                              | `/var/folders/…`                          | `shell.sock` connecting bundled app processes to the shell.                                                                         |

## Layered configuration resolution

`openLayeredConfigStore` (`apps/yuzuos/src/services/system/config.ts`) reads configuration in ascending
precedence:

1. Built-in defaults (`WISHES`)
2. `$XDG_CONFIG_DIRS/yuzuos/{appearance,wallpaper,desktop}.json` (lowest override)
3. `$XDG_CONFIG_HOME/yuzuos/{appearance,wallpaper,desktop}.json` (user choice)

Saving writes each domain atomically (`*.new` + `rename`, mode `0o600`) so configuration can be
tracked in Git/Nix dotfiles without mixing ephemeral window coordinates from `session.json`.
Legacy single-file `~/.local/state/yuzuos/desktop.json` sessions are read transparently on upgrade.

## Wallpaper pack format (`wallpaper.json`)

Multi-colorway and dual Light/Dark wallpapers (such as the bundled **Glide** collection with 7 color
variations) are packaged as self-contained directories with a `wallpaper.json` manifest:

```text
/usr/share/yuzuos/wallpapers/glide/
├── wallpaper.json
├── ocean-light.webp
├── ocean-dark.webp
├── copper-light.webp
├── copper-dark.webp
├── …
└── thumbs/
    ├── ocean-light.webp
    └── …
```

Asset paths in `wallpaper.json` are strictly constrained to stay inside the pack directory.
Discovery (`apps/yuzuos/src/services/system/wallpapers.ts`) scans system packs first and user folders last
so user packs cleanly shadow system packs with the same family ID.

## Global wallpaper and solar appearance lifecycle

Wallpapers are managed globally alongside themes and styles via `@kgx/theme` (`WallpaperRegistry`,
`WallpaperManager`, NOAA solar astronomy `computeSolarState`) and `@kgx/ui` (`KgxWallpaperProvider`,
`useKgxWallpaper`, `WallpaperSurface`):

- **Appearance Mode:** `Light`, `Dark`, or `Auto` (switches at astronomical sunrise and sunset
  derived from coordinates or timezone, or a custom schedule).
- **Wallpaper Behavior:** `Dynamic` (continuous solar elevation interpolation & dual-frame twilight
  crossfade), `Automatic` (tracks system Appearance), `Light (Still)`, or `Dark (Still)`.
- **Shell propagation:** `ShellEnvironmentClock` updates `WallpaperManager`, triggers sunrise/sunset
  transitions (including `org.freedesktop.portal.Settings` `color-scheme` over D-Bus on Linux), and
  updates adaptive window tinting, icon wash, and menu bar contrast simultaneously.
