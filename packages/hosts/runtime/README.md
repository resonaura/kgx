# @kgx/runtime

UI protocol v1 (ADR 0006): KazumiGX components and platform services driven from another
language. The host describes trees of catalogue components by name, patches them, hears their
callbacks as events, calls ref methods and platform services; the runtime renders with React.

- `Runtime`: takes decoded host messages (`receive`) and sends its own (`send`). Components come
  by catalogue name; roots render into surfaces the embedder supplies (a KGX window, a test
  container).
- `serviceAccess(host, catalogue.services)`: the platform services a host may reach, exactly
  the catalogue's members; everything else is denied.
- `encodeMessagePack` / `decodeMessagePack` and `encodeJson` / `decodeJson`: the wire codecs,
  written without `TextEncoder` so they run in QuickJS-ng and Hermes.

The message set, ordering and error codes are in
[docs/architecture/protocol.md](../../../docs/architecture/protocol.md).

Build the workspace with `pnpm build` before the bundle probes. Then
`pnpm --filter @kgx/runtime build:bundle` writes the self-contained VM script and catalogue
metadata under `dist/runtime.bundle.*`. It exposes `KazumiGXRuntime.createRuntime` with
injected AppHost, canvas/image backends and native surfaces. See the protocol architecture
for its host facilities and lifecycle. `check:bundle --native` uses a real native test
renderer; `check:ports --hardware` additionally exercises real OpenGL on supported hosts.
`FrameSession` and `createSession` expose the framed-byte boundary. `@kgx/runtime/stdio`
provides the bounded Node stream adapter; `@kgx/runtime/node` loads the artifact with VM
console output directed to stderr. Launch the verification host directly with
`node packages/hosts/runtime/dist/node/launch.js --headless` after building the workspace and
bundle. Stdout is the binary channel; diagnostics use stderr. `check:stdio` checks real child
processes. `check:conformance` verifies the actual bundle on simultaneous native GPU surfaces,
including all patch operations, events, ref calls, memory-port services, exact RGBA isolation,
render recovery and EOF/malformed-input cleanup. These probes are verified on macOS; they do
not prove other hosts or every catalogue visual state. Live windows, QuickJS and Hermes remain
in the plan.
