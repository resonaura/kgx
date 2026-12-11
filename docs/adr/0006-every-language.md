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

`kgx-runtime` is one artifact per platform: a JavaScript engine, React, the KGX reconciler and
native renderer (`kgx-native`), and a bundle of the catalogue (`@kgx/ui`, `@kgx/charts`,
`@kgx/terminal`, themes, platform services), plus any TypeScript components the app adds.
Rendering stays native; only tree descriptions, events and service calls cross the boundary.

One protocol, two transports:

- **Sidecar, first.** The runtime is a Bun-compiled executable. The host language starts it and
  connects over a local socket from `@kgx/ipc` (ADR 0007), with a per-launch token. Nothing new is
  needed in the engine, it works from any language that has sockets, and a crash stays out of the
  host process. Notebooks (Jupyter) start it from the kernel.
- **In-process, second.** The runtime as a shared library behind the C ABI, embedding a
  JavaScript engine. Candidates: Hermes (React Native's engine, precompiled bytecode, fast start),
  V8 through `deno_core` (Rust-native, JIT), QuickJS-ng (small). A spike chooses by measurement:
  startup, memory, and reconcile throughput on KGX's benchmark scenes. Not decided here.

### UI protocol v1

Frames are length-prefixed; MessagePack by default, JSON for debugging. Every message carries a
protocol version; `hello` negotiates capabilities and checks the catalogue digest.

| Message                                                      | Direction      | Meaning                                                       |
| ------------------------------------------------------------ | -------------- | ------------------------------------------------------------- |
| `hello`                                                      | both           | protocol and runtime versions, catalogue digest, capabilities |
| `mount {root, tree}`                                         | host → runtime | a tree of `{id, type, props, children, slots}` nodes          |
| `patch {root, seq, ops}`                                     | host → runtime | set/remove prop, insert/move/remove/replace child             |
| `ack {root, seq}`                                            | runtime → host | patch applied, or `error` with the failing op                 |
| `event {node, name, payload, seq}`                           | runtime → host | a callback prop fired; `seq` is the last patch seen           |
| `call {node, method, args}` / `result`                       | host → runtime | ref methods: focus, scrollTo, …                               |
| `service {name, method, args}` / `result`, `stream`, `error` | host → runtime | platform services                                             |
| `window {open, update, close}`                               | host → runtime | windows and their options                                     |
| `unmount {root}`                                             | host → runtime | tear a root down                                              |

Node ids come from the host. One ordered stream per root. Controlled values flow back as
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
- Each app carries a JavaScript engine and the bundle; the sidecar costs a process, and every
  event crosses a local socket. Both are measured before 1.0, not assumed.
- Mobile apps in other languages are out of scope for v1.

## Open questions, for spikes

- The in-process JavaScript engine (measure the three candidates).
- MessagePack versus FlatBuffers for big patches (measure on tables and live charts).
- How a host language subscribes to high-rate streams (telemetry into a chart) without a patch
  per sample: likely a stream service the chart consumes inside the runtime.
