# ADR 0006 — All of KazumiGX from any language

Status: **proposed** (K9.1). Supersedes ADR 0005 §3 (the Rust chart core) and its retained-tree
windows as the way other languages build interfaces. ADR 0005's C ABI stays as the boundary.

## Context

The owner (2026-12-11): users get the whole component library and every KGX capability from
any language. TypeScript is the default and the only source; other languages must be as easy to
set up. Components and charts are not rewritten per language.

K8.11 delivered a C ABI (`kgx_c`), theme export, a Rust port of the chart builders
(`kgx_charts`), windows driven by raw retained-tree JSON, and Python, C++, C#, Go and Rust
bindings over that. None of `@kgx/ui` reaches those languages, and the charts are a second
implementation that will drift from `@kgx/charts`.

KGX components are React function components: state, effects, context, animation, gestures,
third-party packages. They need a JavaScript engine and React to run.

## Options

1. Port the library to each language. Rejected by the owner: languages × components, and drift.
2. Transpile TypeScript to each language. Rejected: closures, hooks, effects, npm dependencies
   and JavaScript semantics do not translate faithfully, and a translatable subset would split
   the library into two classes of component.
3. Compile components to declarative IR (`@kgx/ir` `UiNode`, the `native-ir` target). Static
   trees survive; behaviour does not. Kept only as a wire shape for trees a host describes.
4. **Run the TypeScript components in a KGX runtime and drive them from other languages through a
   language-neutral UI protocol, with generated typed bindings.** Chosen. Precedents: NiceGUI
   (Python driving a Vue client), Phoenix LiveView, React Native's bridge, Flutter channels.

## Decision

### Runtime

Revised 2026-12-12. The owner asked for the fastest option with every feature, legacy targets
included, and whether TypeScript can really be compiled.

TypeScript stays the only source. A release bundles the catalogue and the app's own TypeScript
per platform (file suffixes, K9.4) and compiles that bundle ahead of time to the engine's
bytecode, so nothing is parsed at start. Rendering, layout, text and compositing are already
Rust (`kgx-native`); the engine runs React, the reconciler, state and services, and only tree
descriptions, events and service calls cross the language boundary.

| Target                                                     | Engine                     |
| ---------------------------------------------------------- | -------------------------- |
| Other languages on modern desktops (and mobile, later)     | Hermes, `hermesc` bytecode |
| Legacy Windows (95 to XP), and where Hermes does not build | QuickJS-ng, bytecode       |
| TypeScript apps on modern desktops                         | Bun or Node (unchanged)    |

- **Hermes** is React Native's engine and already the mobile host's: a register VM whose bytecode
  loads without parsing, with low memory. One published measurement (soundor, 2026, a JUCE UI
  moved from QuickJS-ng to Hermes bytecode): 16.5 → 10.1 ms per frame on 1,000 React nodes and
  42% less heap. KGX measures its own scenes before relying on that.
- **QuickJS-ng** is pure C11. `host-legacy` already runs whole KGX apps in it, in process, and
  builds for Windows 95, 2000 and XP, with `@kgx/native` bridged to `EmbeddedKazumiGXRenderer`
  and shims for what old systems lack. Legacy parity holds because both engines run the same
  bundle.
- **V8** (`deno_core`) is not planned: a large binary, a slower start, no JIT allowed on iOS and
  no legacy build. It returns only if measurements show sustained computation Hermes cannot carry.

One protocol, two transports:

- **In process, first.** The runtime is a library behind `kgx_c`; the host language links it and
  frames move as byte buffers through calls, with no extra process and no socket per event.
  QuickJS-ng comes first because `host-legacy`'s integration exists and builds for every target;
  Hermes follows behind the same entry points, and each platform ships the engine that measures
  faster there.
- **Sidecar, second.** The same runtime as an executable over `@kgx/ipc` (ADR 0007) with a
  per-launch token, for crash isolation, notebooks (Jupyter starts it from the kernel) and
  remote hosts.

Compiling TypeScript to machine code was considered:

- Static Hermes compiles typed JavaScript to C and then to native code. TypeScript reaches it
  through a conversion to Flow; the project calls this experimental and not ready for production.
- Porffor compiles JavaScript ahead of time to Wasm or C: 95.5% of Test262 on 2026-11-28
  (test262.fyi), no `eval` or `Function`, limited async; experimental.
- AssemblyScript and other TypeScript-subset compilers reject React and closures over objects,
  so the library would split in two.

Bytecode is the compilation that ships. Static Hermes and Porffor are tracked as accelerators for
hot, typed modules (reconciler diffing, chart maths), adopted only when a spike shows a measured
gain and the conformance suite passes unchanged.

### UI protocol v1

Frames are length-prefixed; MessagePack by default, JSON for debugging. Every message carries a
protocol version; `hello` negotiates capabilities and checks the catalogue digest.

| Message                                              | Direction      | Meaning                                                       |
| ---------------------------------------------------- | -------------- | ------------------------------------------------------------- |
| `hello`                                              | both           | protocol and runtime versions, catalogue digest, capabilities |
| `mount {root, tree, window?}`                        | host → runtime | a tree of `{id, type, props, events, children, slots}` nodes  |
| `patch {root, seq, ops}`                             | host → runtime | set/remove prop, insert/move/remove/replace child             |
| `ack {root, seq}`                                    | runtime → host | patch applied, or `error` with the failing op                 |
| `event {node, name, args, seq}`                      | runtime → host | a callback prop fired; `seq` is the last patch seen           |
| `call {node, method, args}` / `result`               | host → runtime | ref methods: focus, scrollTo, …                               |
| `service`, `subscribe` / `result`, `stream`, `error` | host → runtime | platform services, calls and subscriptions                    |
| `window {root, options}`                             | host → runtime | the root's window options                                     |
| `unmount {root}`                                     | host → runtime | tear a root down with its window                              |

Implemented in `@kgx/runtime` (K9.1b1); the details are in `docs/architecture/protocol.md`. Node ids come from the host. One ordered stream per root. Controlled values flow back as
patches; an event older than the latest patch is marked stale, so the host can drop it. Large
payloads (chart series, images, tables) travel as binary attachments beside the frame, and as
shared memory for the in-process transport.

### Catalogue and generated bindings

`kgx catalogue` reads the TypeScript sources through the compiler API and writes
`catalogue.json`: every exported component and service, with props (types turned into the IDL
below), events (callback props and their payload types), ref methods, slots (`children` and
`ReactNode` props), defaults and doc comments. It is versioned with each release, and CI fails
when it drifts from the sources.

Type mapping: primitives; literal unions become enums; objects become records; arrays; optional
fields; `ReactNode` becomes a slot. Callbacks become events when their arguments serialize.
Non-serializable props (functions that return values, class instances, render props) are marked
TypeScript-only. A component whose required props are TypeScript-only is TypeScript-only, and
the catalogue's coverage report lists it, so a gap is visible instead of silent.

Bindings are generated from the catalogue, never hand-written: Python (typed builders, sync and
asyncio), C# (records, events, async), Go (structs, functional options, channels), C++
(header-only), Rust (builders); Swift, Kotlin and Java later. Names and docs match TypeScript.
Each binding ships a small state layer (signals, or `render(state) -> tree` with keyed diffing
inside the binding), so a user writes the interface as a function of state and the binding sends
patches.

Custom components in another language compose catalogue components. New visual primitives stay
in TypeScript: an app may add its own TypeScript package to the runtime bundle, and
`kgx bindings` generates bindings for it too.

### Setup and packaging

`kgx create --lang python|csharp|go|cpp|rust` scaffolds a project with `kgx.json` (identity,
fonts, packaging: ADRs 0003, 0004, 0008), the runtime pinned to the release, and generated
bindings. Language packages carry the runtime per platform: PyPI wheels per platform, NuGet
runtime packages per RID, a Go module that fetches a pinned runtime, crates with a build script.
Publishing anywhere stays behind the plan's publication gates.

### ADR 0005 after this

- Kept: `kgx_c` (it gains the in-process runtime entry points) and theme export
  (`exportThemeData`, generated from TypeScript, not a port).
- Superseded: `kgx_charts` and raw retained-tree windows as a user-facing API. Charts come from
  `@kgx/charts` through the runtime; SVG, PNG and PDF export come from offscreen capture.
  `kgx_charts` is frozen now (fixes only) and removed with its bindings once the runtime renders
  and exports charts at parity.

## Consequences

- One implementation of every component; a change reaches every language with the next release.
- Each app carries a JavaScript engine and the bytecode bundle. In process, an event costs a call;
  the sidecar costs a process and a local socket. Both are measured before 1.0, not assumed.
- Mobile apps in other languages are out of scope for v1.

## Open questions, for spikes

- Hermes against QuickJS-ng on KGX's benchmark scenes, per platform: startup, memory, reconcile
  throughput and binary size; Hermes builds for Windows and Linux.
- Static Hermes and Porffor for hot modules, once either is stable.
- MessagePack versus FlatBuffers for big patches (measure on tables and live charts).
- How a host language subscribes to high-rate streams (telemetry into a chart) without a patch
  per sample: likely a stream service the chart consumes inside the runtime.
