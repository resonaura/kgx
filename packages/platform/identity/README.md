# @kgx/identity

App identity for KazumiGX builds. A project describes itself once in `kgx.json`; every build
target writes that description where its platform looks, and turns one PNG into every icon.

```json
{
  "$schema": "node_modules/@kgx/identity/schema.json",
  "name": "Notes",
  "id": "com.example.notes",
  "version": "1.2.0",
  "build": 12,
  "description": "Plain notes",
  "creator": "Example Studio",
  "category": "productivity",
  "icon": "assets/icon.png",
  "documents": [{ "name": "Note", "extensions": ["note"] }]
}
```

`version`, `description`, `creator` and `homepage` fall back to `package.json`; `copyright`
defaults to the creator and this year. Problems are reported together, by field.

## Icons

`icon` is a square PNG, 1024 px recommended, and everything else is generated from it. To use
hand-made files, give an object: `{ "png": …, "ico": …, "icns": …, "linux": { "16": … } }`.

- **macOS**: the `.icns` is used as given, or built with every size from 16 to 1024 px.
- **Windows**: entries of a supplied `.ico` are kept. Windows 95 to XP read only BMP entries,
  so 16, 32 and 48 px get them at 4 bits (VGA palette), 8 (a palette for the image), 16 and 24
  bits, dithered, and at 32 bits with alpha; 64 to 256 px are PNG for Vista and later. A
  missing depth is drawn from the supplied image of that size when there is one, so hand-drawn
  pixel art carries over.
- **Linux**: hicolor PNGs from 16 to 512 px; supplied ones are used and their size checked.
- **Web**: `favicon.ico` and manifest icons.

## What each platform gets

| Target  | Files                                                                |
| ------- | -------------------------------------------------------------------- |
| macOS   | `Info.plist`: identity, category, document types, exported UTIs      |
| Windows | version resource and icons, through Bun or a resource script         |
| Linux   | `.desktop`, shared-mime-info XML, AppStream metainfo                 |
| Web     | `manifest.webmanifest` with file handlers, page head tags            |
| Mobile  | Expo config: bundle id, build number, document types, intent filters |

`documents` lists file types (`extensions`, optional `mime`, `uti`, `icon`, `role`); `owned:
false` opens a type without claiming it, and `package: true` makes a folder one document on
macOS. `folders` names icons for folders the app creates.

Generated files are checked with `plutil`, `xmllint`, `iconutil` and `llvm-rc` where installed.
Running a built app on Windows and Linux is not verified yet.
