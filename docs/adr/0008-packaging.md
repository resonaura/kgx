# ADR 0008 — Packaging from `kgx.json`, for every system and engine

Status: **proposed** (K9.8, K9.9).

## Context

The owner (2026-12-11) wants KGX's own packaging configuration instead of files like Haus's
`apps/desktop/electron-builder.yml`, configurable for every system and engine. That file is
Electron-only. It repeats the identity (`appId`, `productName`, icons, category), writes
platform permission strings inline (`NSLocalNetworkUsageDescription`,
`NSMicrophoneUsageDescription`), keeps `asarUnpack` for koffi by hand, and lists installer
targets per OS.

`kgx.json` already describes the app (K8.12): identity, icons, file associations, generating
Info.plist, Windows VERSIONINFO, `.desktop`, AppStream, the Expo config and the web manifest,
and the native engine's `.app` bundle (`prepareDesktop`).

## Decision

### Configuration

`kgx.json` gains `capabilities` and `package`. Identity, icons, fonts, file associations,
`sidecars` and `modules` (ADR 0007) keep their own sections, and packaging never repeats them.
Haus's Electron configuration becomes:

```json
{
  "name": "Haus",
  "id": "app.haus.desktop",
  "category": "lifestyle",
  "capabilities": {
    "localNetwork": "Connect to your Haus Hub and discover devices on your local network.",
    "microphone": "Use the microphone to speak through a camera when you press Talk."
  },
  "package": {
    "engines": ["native", "electron"],
    "output": "../../release",
    "artifactName": "{name}-{version}-{os}-{arch}.{ext}",
    "files": {
      "include": ["out/**"],
      "exclude": ["out/media/**"],
      "resources": [{ "from": "out/media", "to": "media" }],
      "licenses": ["../../LICENSE", "../../THIRD_PARTY_NOTICES"]
    },
    "macos": {
      "targets": ["dmg", "pkg"],
      "pkg": { "installLocation": "/Applications", "scripts": "pkg-scripts", "relocatable": false },
      "sign": { "identity": "-" }
    },
    "windows": {
      "targets": ["nsis"],
      "installer": {
        "oneClick": false,
        "perMachine": false,
        "elevation": true,
        "chooseDirectory": true,
        "shortcuts": ["desktop", "startMenu"]
      }
    },
    "linux": {
      "executable": "haus",
      "maintainer": "Haus contributors <noreply@github.com>",
      "targets": ["AppImage", "deb", "rpm", "pacman", "tar.gz"],
      "pacman": { "compression": "zstd" }
    },
    "overrides": { "electron.linux": { "targets": ["AppImage"] } }
  }
}
```

Rules:

- One JSON Schema (editor completion). Validation reports every problem at once, as
  `parseIdentity` does.
- Overrides apply by engine, by OS, then by `engine.os`. Objects merge, arrays replace.
- Native modules and sidecars are unpacked and signed automatically; the config has no
  `asarUnpack`.
- Secrets (signing certificates, notarization credentials, update keys) come from the
  environment or a keychain reference, never from `kgx.json`.
- `kgx package [--engine] [--os] [--target] [--arch] [--dry-run]`; the dry run prints inputs,
  outputs and every external tool it would call.

### Capabilities

A capability is one sentence for the user, mapped to every platform. An unknown capability is an
error (deny by default). The table grows with real uses:

| Capability      | macOS / iOS                                           | Android                                | Windows (MSIX)               | Linux (Flatpak)                 |
| --------------- | ----------------------------------------------------- | -------------------------------------- | ---------------------------- | ------------------------------- |
| `localNetwork`  | `NSLocalNetworkUsageDescription`, `NSBonjourServices` | `ACCESS_NETWORK_STATE`, multicast lock | `privateNetworkClientServer` | `--share=network`               |
| `microphone`    | `NSMicrophoneUsageDescription`                        | `RECORD_AUDIO`                         | `microphone`                 | `--socket=pulseaudio`           |
| `camera`        | `NSCameraUsageDescription`                            | `CAMERA`                               | `webcam`                     | `--device=all`                  |
| `bluetooth`     | `NSBluetoothAlwaysUsageDescription`                   | `BLUETOOTH_CONNECT`                    | `bluetooth`                  | `--allow=bluetooth`             |
| `notifications` | (runtime request)                                     | `POST_NOTIFICATIONS`                   | (none)                       | `org.freedesktop.Notifications` |

### Backends

- **Engines.** Native: `prepareDesktop` (exists) plus Bun compile. Electron: KGX assembles main,
  preload and renderer (ADR 0007), writes the asar archive itself (the format is documented, and
  `@electron/asar` is the reference), and places the Electron binary. Web: a static build or PWA.
  Mobile: Expo and EAS configuration from the identity (exists).
- **Formats KGX writes itself**, where the format is simple and documented: the `.app` bundle
  (exists), zip, tar.gz, deb (ar with `control.tar` and `data.tar`), pacman (`.PKGINFO`,
  `.MTREE`, tar.zst), AppImage (`mksquashfs` plus the AppImage runtime).
- **Formats built with the platform's official tool:** dmg (`hdiutil`, macOS only), pkg
  (`pkgbuild`, `productbuild`), rpm (`rpmbuild`), NSIS (`makensis`), MSI (WiX), MSIX
  (`makeappx`). Signing: `codesign` and `notarytool`; `signtool` or `osslsigncode`; GPG for Linux
  repositories.
- **Where each runs:** Linux formats on any host where the tools exist; dmg and pkg only on
  macOS; Windows installers on Windows, or on Linux through `makensis` and `osslsigncode`.
- **Legacy Windows:** the legacy host's packager (`packages/hosts/legacy`) becomes a backend for
  Windows 95, 2000 and XP.
- **Migration:** at first, `--engine electron` may generate an electron-builder configuration
  from `kgx.json` and run it, so Haus can delete its YAML at once. Each format then moves to a KGX
  backend, and electron-builder is dropped when none is left.

### Acceptance

A format is done when its artifact installs, launches and uninstalls on the target OS. Until it
has run there, it is NOT VERIFIED. Every backend has golden tests of what it writes (file lists,
control files, plists, manifests).

## Consequences

- Haus deletes `electron-builder.yml` (Haus plan P73), and one file describes the app for every
  engine.
- KGX maintains format writers and tool drivers, so every format needs fixtures and runs on CI
  for every OS it claims.
