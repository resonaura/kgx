# ADR 0004 — App fonts and system fonts

Status: **proposed** (K8.13)

## Context

An app needs its own typography on every target (web DOM, web WASM, macOS, Windows, Linux,
iOS, Android, and legacy Windows back to Windows 95) while still reaching the system's installed
fonts for UI chrome, fallback glyphs, and user-chosen faces. Today only the low-level
`renderer.registerFont(bytes)` exists on the desktop engine, and themes hard-code font stacks
without a single place in a project to declare bundled font files.

## Decision

1. **One declaration in `kgx.json`.** Projects list redistributable font faces under `fonts[]`
   (`family`, `file`, optional `weight` as `100..900` or `[min, max]` for variable fonts,
   `style`: `normal | italic | oblique`, `display`: `auto | block | swap | fallback | optional`).
   Only fonts explicitly supplied by the project are embedded; KazumiGX bundles no Microsoft
   fonts (K6.6).
2. **Build-time validation.** `@kgx/identity` checks font file headers (`.ttf`, `.otf`, `.woff`,
   `.woff2`, `.ttc`) in pure TypeScript without external tools. Missing files fail the build;
   `.woff`/`.woff2` files warn when targeting native desktop or mobile renderers that require
   TrueType/OpenType bytes.
3. **Web target.**
   - **DOM:** `@kgx/identity/vite` serves and emits declared font files under `<base>fonts/`,
     generates `<base>fonts.css` (`@font-face` rules), and links it from `<head>` when `fonts[]`
     is non-empty.
   - **WASM:** `KazumiGXRenderer` exposes `registerFont(bytes)` and `listFonts()`. `@kgx/identity`
     emits `<base>fonts.json` and exports `registerWasmFonts()` so WASM apps fetch and register
     declared TrueType/OpenType fonts at startup.
4. **Desktop target (modern native engine).**
   - `render(node, { fonts })` in `@kgx/react` registers supplied font buffers right after window
     creation and before the first React mount so initial layout uses the app's fonts.
   - `@kgx/identity` provides `loadProjectFonts()` (for dev) and `@kgx/identity/bun`
     (`kgxFontsBunPlugin()`), which embeds declared `.ttf`/`.otf` fonts into single-file
     `bun build --compile` executables as a virtual module (`virtual:kgx-fonts`).
   - `listFonts()` exposes the platform text system's enumerated font families (`all_font_names()`)
     across N-API, `TestKazumiGXRenderer`, WASM, and the legacy embedded host.
5. **Mobile target (Expo).** `expoConfig()` adds the `expo-font` plugin entry for declared
   `.ttf`/`.otf` files when `fonts[]` is non-empty, and `expoFontMap()` produces a family-to-path
   map for runtime loading.
6. **Legacy Windows (Windows 95 through XP).**
   - `kgx_cosmic_text::legacy_fonts` loads `%WINDIR%\Fonts` via `GetWindowsDirectoryA`/`W`
     (avoiding Vista+ `SHGetKnownFolderPath`) and picks real available fallback families for
     `sans-serif`, `serif`, and `monospace` instead of assuming absent families.
   - `kgx_windows_legacy` loads per-process app fonts into GDI via runtime-probed
     `AddFontMemResourceEx` on Windows 2000+, falling back on Windows 95/98/ME to a
     process-private temporary file registered with `AddFontResourceA` and removed on drop, and
     enumerates GDI system families via `EnumFontFamiliesExA`/`W`.

## Consequences

- Every target reads the same `fonts[]` list from `kgx.json` with no duplicated font manifests.
- Formatters, header checks, Vite dev/build output, Expo config, `listFonts()`, and macOS
  `registerFont()` auto-registration are tested locally.
- Live runtime execution on Windows (modern and 95/2K/XP), Linux, iOS, Android, and browser WASM
  remains NOT VERIFIED until run on those targets.
