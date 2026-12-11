# @kgx/app

One app source for every KazumiGX engine (ADR 0007). This first slice (K9.4) covers platform
isolation; the host port and engine adapters (K9.2) build on it.

## Platform files

Put platform code beside a base file. A relative import picks the most specific file for the
target, the OS before the engine, as in React Native:

| Import     | macOS, native engine | macOS, Electron                                                     | Windows, legacy host                                                |
| ---------- | -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `./camera` | `camera.macos.ts`    | `camera.macos.electron.ts`, `camera.macos.ts`, `camera.electron.ts` | `camera.windows.legacy.ts`, `camera.windows.ts`, `camera.legacy.ts` |

Each list falls back to the base `camera.ts`. OS suffixes: `macos`, `windows`, `linux`, `ios`,
`android`, `web`. Engine suffixes: `electron`, `legacy`. The native engine has none, because its code
is the base file and Metro reserves `.native` for any mobile platform. A platform file that imports
its own base (`./camera` inside `camera.macos.ts`) gets the base.

- Bun: `kgxPlatformBunPlugin()` from `@kgx/app/bun` in `Bun.build` and, for `bun --hot`, in a
  `Bun.plugin()` preload. Pass `platformConditions(target)` as `conditions` too.
- Vite: `kgxPlatform()` from `@kgx/app/vite` (the browser by default).
- Metro: nothing to add; it already resolves `.ios`, `.android` and `.web`.
- `kgx check` typechecks the project once per target, as that target resolves imports, and fails when
  a platform file lacks something its base file exports.

Libraries can export per-platform entries under the conditions `kgx-<os>` and `kgx-<os>-<engine>`.

## At runtime

`platform.os`, `platform.engine`, `platform.version` (undefined when unknown) and
`platform.has(capability)`. Unknown capabilities are unsupported. Engine adapters call
`configurePlatform()` and `registerCapabilities()`; without them the platform is detected from the
runtime.
