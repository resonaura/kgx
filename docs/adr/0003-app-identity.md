# ADR 0003 — App identity: metadata, icons, documents

Status: **proposed** (K8.12)

## Context

The owner wants a built KazumiGX app to be complete without extra work: its name, creator,
version and icons in the places each platform reads them; icons a user can replace easily,
from one PNG or from hand-made `.icns` (macOS), `.ico` (Windows) and per-size PNGs (Linux);
file associations and folder icons; a resource-only icon DLL on Windows; and icons legacy
Windows can show (it reads only BMP entries, ideally at 4, 8, 16 and 24 bits). Today the
templates set only a window title, and the legacy host embeds only a manifest.

## Decision

1. **One description per project: `kgx.json`** at the project root, JSON with a JSON Schema, so
   the TypeScript tooling and the K8.11 toolkits (Python, C#, Go, C++, Rust) read the same file.
   Fields: `name`, `shortName`, `id` (reverse DNS), `version` and `build`, `description`,
   `creator`, `copyright`, `homepage`, `category`, `icon`, `documents`, `folders` (and `fonts`,
   K8.13). Absent values fall back to `package.json` (`version`, `description`, `author`).
2. **`@kgx/identity`** (`packages/platform/identity`) parses and validates it, generates every
   platform file and processes the images. Plain TypeScript on Node built-ins (`zlib`), so it runs
   under Node and Bun on any OS, and Windows icons can be built on a Mac: no ImageMagick,
   `iconutil` or resource compiler.
3. **Icons.** Omitting `icon` uses the owner's KazumiGX assets from `assets/brand`; exact copies
   ship with `@kgx/identity` for builds outside this checkout (owner, 2026-12-12). A custom icon
   requires a square PNG (1024 px recommended); its optional `.icns`, `.ico` and `icon.linux`
   (size → PNG) are used as given, and missing formats are generated from its PNG. Explicit
   missing files are errors. Outputs: the macOS bundle (`.icns`), the Windows exe and DLL, Linux
   hicolor sizes, Expo (iOS, Android), web favicons and manifest icons.
4. **Legacy Windows icons.** Windows 95 to XP read only BMP entries. For 16, 32 and 48 px the
   `.ico` gets BMP entries at 4 bits (the 16-colour VGA palette), 8 bits (a palette chosen for
   the image), 16 bits (5-5-5) and 24 bits (with a 1-bit mask), plus 32-bit BMP for XP and the
   PNG 256 px entry for Vista and later. Entries a supplied `.ico` already has at that size and
   depth are kept (hand-drawn pixel art wins); the rest are resized from the closest larger image
   and quantized with Floyd–Steinberg dithering. Transparency below 50 % alpha goes to the mask.
5. **Windows resources** are written in TypeScript: VERSIONINFO (name, creator, version,
   copyright, description), icon groups, the manifest. They go into a `.res` for the Rust legacy
   host, into a resource-only DLL (no code) that holds every icon for shell registrations, and
   into the compiled Bun executable's resource section.
6. **macOS.** The desktop build produces `<Name>.app`: the executable, `Info.plist` (identity,
   `CFBundleDocumentTypes`, exported UTIs, `LSTypeIsPackage` for container documents) and the
   `.icns`.
7. **Linux.** A `.desktop` file (with `MimeType`), hicolor icons, AppStream metainfo, and a
   shared-mime-info XML for document types.
8. **Documents and folders.** `documents[]`: name, extensions, MIME type, UTI, icon, role (editor
   or viewer), and `package: true` for container documents (a folder shown as one file on macOS).
   `folders[]`: icons for folders the app creates (Windows `desktop.ini`, macOS custom icon,
   Linux where the file manager supports it). Windows registrations are written by the installer
   or, per user, by the app on request; never silently.
9. **Templates** ship `kgx.json` and `assets/icon.png`, `icon.ico` and `icon.icns`: the KazumiGX
   logo, replaced by the user's own files.

## Consequences

- Work lands in slices: the package with the schema and image pipeline (PNG, resize, quantize,
  ICO, ICNS); platform generators; the macOS bundle and Windows resources in the desktop build;
  web and Expo wiring; documents and folders; the legacy host reading `kgx.json` in place of its
  product file.
- Generators and codecs are unit-tested, including round trips and depth variants; PE output is
  checked by parsing it back. Each OS stays NOT VERIFIED until an app is run there.
- Signing, notarization, installers and store packages are out of scope here.
