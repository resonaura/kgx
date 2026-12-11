# ADR 0007 — One app source for every engine, and no ceiling on system APIs

Status: **proposed** (K9.2–K9.7).

## Context

The owner (2026-12-11):

- A desktop app's source is the same for the native engine (Bun-compiled, KGX renderer) and for
  Electron. Platform-specific code is isolated, and isolating it is easy.
- KGX's wrappers are the default for system APIs, but they are not a ceiling: an app can add native
  modules per platform, in the platform's own languages or in TypeScript (koffi and the like).
- An IPC and datagram toolkit for every platform, and an easy way to run side processes, as
  ResoStage does.
- Everything works on legacy Windows too. Where the OS lacks something, KGX supplies it (its own
  code, a sidecar, a remote host) instead of dropping the feature. KGX's own encryption is
  approved for this.

What exists: Haus keeps two different apps, `apps/desktop/src/gpui` (native engine) and
`apps/desktop/src/electron` (main, preload, renderer), with a hand-written IPC router.
KGX has `@kgx/host-electron` (window chrome, IPC router, preload bridge), `@kgx/native`,
`@kgx/platform-desktop` (clipboard, dialogs, keyring, menus, quit), `@kgx/platform-materials`,
`@kgx/haptics` and `@kgx/touchbar`, several of them over koffi.

ResoStage's pattern, for reference: the Electron shell starts or connects to a native Core
process. Lifecycle travels as JSON lines over a local stream socket (AF_UNIX, or a named pipe on
Windows); the Core gets `--ipc-socket <path>` and sends `ready`. Commands go over HTTP/TCP, live
telemetry over UDP, and discovery over UDP broadcast. Session ids and epochs keep a restarted Core
from being mistaken for the old one, and the same API reaches a Core on another computer.

## Decision

### 1. App shape

`app/` holds the React tree and the app's logic, written against `@kgx/ui` and `@kgx/app`. The
engine is a build choice in `kgx.json` (`native`, `electron`, `web`, `mobile`, and `legacy` where
the Windows 95–XP host's subset allows), never an import in app code. The `desktop` and `cross`
templates are rebuilt on this shape.

### 2. `@kgx/app`: one host port, an adapter per engine

The port covers windows (open, options, chrome, insets, window-controls placement), lifecycle
(ready, quit, single instance, deep links, open-file), menus, tray, dialogs, clipboard,
notifications, secure storage, appearance and materials, haptics, Touch Bar, updater, file
associations, power events, and the app's own services (§3). Adapters: `@kgx/app/native`,
`@kgx/app/electron`, `@kgx/app/web`, `@kgx/app/mobile`, built from the existing platform packages.
Every service reports `supported` for the running OS and engine; an unsupported call throws a typed
error and never quietly does nothing.

### 3. Host modules: privileged code without hand-written IPC

Code that needs Node or Bun, the file system, native modules or sockets lives in `*.host.ts`
modules. On the native engine they run in-process. On Electron they run in the main process, and
the renderer gets a typed proxy that KGX generates into the preload (`contextBridge`), with
arguments validated against the declared types and Electron's security defaults kept
(`contextIsolation`, no `nodeIntegration`, one bridge). On the web a host module is unavailable
or bound to a declared server. Same source everywhere; KGX's build decides where it runs. An
app no longer writes an IPC router; KGX keeps `ElectronIpcRouter` as an internal detail.

### 4. Platform isolation

- File suffixes beside a base file: the OS suffixes `x.macos.ts`, `x.windows.ts`, `x.linux.ts`,
  `x.ios.ts`, `x.android.ts`, `x.web.ts`, and the engine suffixes `x.electron.ts` and
  `x.legacy.ts`, combinable as `x.macos.electron.ts`. A target tries OS and engine, then OS, then
  engine, then the base (the OS wins, as in React Native). The native engine has no suffix: its
  code is the base file, and Metro reserves `.native` for any mobile platform.
- Resolved by `@kgx/app`'s Bun build plugin, a Bun preload for `bun --hot` (Bun 1.4 runs a runtime
  plugin's `onResolve` only for the entry point, so the preload redirects base files at load
  time), and a Vite plugin. Metro resolves `.ios`, `.android` and `.web` itself.
- A platform file may not import its own base: TypeScript and Metro resolve that import to the
  file itself, so KGX's resolvers report it too. Shared code goes in a module of its own.
- The base file declares the interface. `kgx check` fails when a platform file lacks a value its
  base exports or gives it an incompatible type (top-level literal types are widened, so
  `supported = false` and `supported = true` conform), and typechecks the project once per
  target with TypeScript's `moduleSuffixes`, as that target resolves imports.
- Package export conditions `kgx-<os>` and `kgx-<os>-<engine>` for libraries, passed by the Bun
  and Vite plugins and, for Metro, by `withKgxPlatform`.
- At runtime, `platform.os`, `platform.engine`, `platform.version` (undefined when unknown) and
  `platform.has(capability)`, which denies capabilities nobody registered.

### 5. Native modules

- **TypeScript FFI:** `@kgx/ffi`, one declaration API over koffi (Node, Electron) and Bun (koffi
  through Node-API, or `bun:ffi`). Check first that koffi runs under Bun; if it does, koffi is the
  single backend. Packaging unpacks it automatically: no `asarUnpack` in app config.
- **Native code in the platform's language:** a Node-API addon loads in Node (Electron) and in
  Bun, so one addon serves both engines. `kgx native add <name> --lang rust|c|cpp|swift|objc|csharp`
  scaffolds a module: napi-rs for Rust, node-addon-api for C and C++, Swift and Objective-C through
  a C ABI shim (`@_cdecl`) wrapped by Node-API, C# through NativeAOT exports with a C ABI.
  `kgx build` compiles it per target, signs it and bundles it (embedded by Bun compile, unpacked
  for Electron); TypeScript declarations are generated where the toolchain allows, else written by
  hand beside the module.
- **Mobile:** the same command scaffolds Expo modules (Swift, Kotlin) for `ios` and `android`.
- Platform suffixes and modules combine: `camera.macos.ts` imports the Swift module, and
  `camera.windows.ts` the C++ one.

### 6. `@kgx/ipc`: the same transport API on every engine and OS

- **Streams:** Unix domain sockets (macOS, Linux), named pipes (Windows), TCP, and WebSocket for
  browsers and remote peers. Length-prefixed frames (JSON lines in debug mode); request and
  response with ids, events, streams, cancellation, timeouts, backpressure and a maximum message
  size.
- **Datagrams:** UDP unicast, broadcast and multicast, plus Unix datagram sockets on POSIX.
  Helpers for telemetry (sampled, loss-tolerant, sequence-numbered, latest wins) and discovery
  (announce and listen, with session ids).
- **Typed contracts:** a service is declared once in TypeScript (types plus runtime validators),
  and clients for other languages are generated from the same IDL as ADR 0006's catalogue.
- **Security:** local sockets are owner-only (mode 0600, a pipe DACL for the user). Every
  connection presents a per-launch token. Remote access is off until enabled, and then runs over
  the secure channel below. Discovery never authenticates anything.
- **Secure channel:** one encrypted channel for every remote link on every OS, Windows 95
  included, so no feature waits for the system's TLS. A Noise handshake (XX for pairing, IK
  afterwards) with X25519, ChaCha20-Poly1305 and BLAKE2s; a long-term key per device, paired with
  a short code the way a Hub pairs; nonces against replay; rekeying on long sessions. The channel
  is KGX's, the cryptography is not: primitives come from audited libraries, Monocypher (C,
  CC0/BSD-2-Clause, builds for 32-bit legacy Windows), `snow` (Rust, Apache-2.0/MIT), and
  `@noble/curves` and `@noble/ciphers` or Node's `crypto` (TypeScript). KGX writes no primitive
  of its own. Every implementation passes the Noise test vectors and talks to the others
  (C to Rust to TypeScript) in CI. TLS and WSS remain only where a browser requires them.
- **Reach:** Bun and Node directly; Electron's main process directly and its renderer through host
  modules; React Native and the legacy Windows host through native modules (Winsock, and named
  pipes where the OS has them).

### 7. `@kgx/sidecar`: side processes

- Declared in `kgx.json` `sidecars`: a binary per OS and architecture (built by the project or
  prebuilt), arguments, environment, working directory, restart policy, readiness (a `ready`
  message on the IPC channel), health checks, shutdown (a message, then a signal, then a
  timeout), and logs routed into `@kgx/log`.
- The app process owns each sidecar. Session ids and epochs mean a restarted sidecar is never
  taken for the old one. A sidecar dies with its parent: kqueue `NOTE_EXIT` or a watch pipe on
  macOS, `PR_SET_PDEATHSIG` on Linux, a job object on Windows.
- Connection: the socket path or pipe name and the token are passed as arguments; UDP telemetry
  is optional. The same protocol reaches a sidecar on another computer when remote mode is
  explicitly enabled.
- Sidecar SDKs implement the framing and the handshake in C/C++, Rust, Go, Python and C#, so a
  sidecar in any of those languages plugs in.
- Packaging copies sidecars per target, signs them with the app, and keeps them outside archives
  (ADR 0008).

## Consequences

- The Electron process split hides behind host modules. The generated proxy is the only bridge,
  so it carries the security review: validate every argument, and expose nothing else.
- Haus moves `apps/desktop` to one `app/` plus engine configuration, and drops the gpui names
  (Haus plan P71, P72).
- New packages: `@kgx/app`, `@kgx/ffi`, `@kgx/ipc`, `@kgx/sidecar`. Each one needs a real
  consumer, its templates and Haus, before it is added.
