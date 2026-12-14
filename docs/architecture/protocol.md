# UI protocol v1

How a host in another language drives KazumiGX components (ADR 0006). `@kgx/runtime`
implements the runtime side; it runs in Bun and Node today, and is written for QuickJS-ng and
Hermes (no `TextEncoder`, no Node APIs).

## Values and codecs

Values are plain data: null, booleans, finite numbers, strings, bytes, lists and string-keyed
records. MessagePack is the default codec (no extension types; integers past 2^53 are refused);
JSON is for debugging, with bytes as `{"$bytes": base64}`. Every message carries `v: 1`; another
version is refused with `version`.

## Messages

Host to runtime:

| Message                                | Meaning                                                  |
| -------------------------------------- | -------------------------------------------------------- |
| `hello {catalogue?}`                   | the runtime answers with its own `hello`                 |
| `mount {root, tree, window?}`          | create a root in a window; acknowledged as patch 0       |
| `patch {root, seq, ops}`               | apply ops; `seq` must grow; acknowledged with `ack`      |
| `window {root, options}`               | new options for the root's window                        |
| `unmount {root}`                       | close the root and its window                            |
| `call {id, root, node, method, args}`  | a ref method on a node mounted with `ref: true`          |
| `service {id, service, member, args?}` | a platform call, or a value read (`platform.os`)         |
| `subscribe {id, service, member}`      | a platform subscription; items come as `stream`          |
| `unsubscribe {id}` / `reply {id}`      | end a subscription / finish an item that asked for reply |

Runtime to host: `hello {protocol, runtime, catalogue, capabilities}`, `ack {root, seq}`,
`event {root, node, name, args, seq}`, `result {id, value}`, `stream {id, args, reply?}` and
`error {code, message, root?, seq?, op?, id?}`.

`catalogue` in `hello` is the SHA-256 of the catalogue the bindings were generated from; a host
generated from another catalogue gets `catalogue` back.

## Trees and patches

A node is `{id, type, props?, events?, ref?, children?, slots?}`, or `{id, text}` for text. Ids
come from the host and are unique within a root. `type` is a catalogue component name; anything
else is `unknown-type`. `events` lists the callback props the host listens to; `slots` holds
element props such as `icon`.

Ops: `set` and `unset` props, `listen` and `unlisten` events, `text`, `insert {parent, slot?,
index, node}`, `move {node, index}` within its list, `remove` and `replace {node, with}`. A patch
applies whole or not at all: the first failing op is reported with its index (`op`), the tree
stays as the last acknowledged patch left it, and the sequence number is not used up.

Only the nodes a patch touched and their ancestors render again; unchanged subtrees keep their
elements, so React skips them.

## Events

A listened callback becomes `event` with `seq`, the last patch the root had applied. An event
whose `seq` is older than the host's latest patch was produced against an older tree, and the
host may drop it. `args` are the callback's data arguments: event objects, functions and class
instances are left out, the same parameters the catalogue omits, so the rest line up with the
catalogue payload. Controlled values flow back as patches (`onCheckedChange` → `set checked`).

Callbacks belong to a live root, node and event subscription. Unmount, node removal and
unlisten revoke them permanently, including after an identifier is reused. Ordinary patches
retain the callback and read the current sequence; rejected patches preserve the subscription.

## Services

The runtime reaches only the catalogue's service members (`serviceAccess`): a name not listed is
`denied` before anything on the host object is touched. Calls answer with `result` or `error`
(an `UnsupportedError` keeps its message). A subscription answers `result` once it is active,
then sends `stream` items; a listener the service awaits (`lifecycle.onBeforeQuit`) sends
`reply` with its item and holds the service until the host replies or unsubscribes.

## Errors

`bad-message`, `version`, `catalogue`, `unknown-root`, `root-exists`, `unknown-type`,
`unknown-node`, `duplicate-node`, `bad-op`, `stale-seq`, `render` (a component threw; the next
patch renders again), `no-handle`, `denied` and `failed`. The runtime never throws at the host:
every problem comes back as an `error` carrying the root, sequence or id it could read.

## VM-safe React entry

`@kgx/react/portable` exposes renderer-injected React roots, hooks and controls. The
`kgx-vm` export condition selects the same entry for `@kgx/react`, so component libraries can
keep their ordinary imports while a VM bundle supplies its renderer from the host. The host
entry retains native bootstrap, window management, automation and process utilities.

`pnpm --filter @kgx/react check:portable` builds the conditional entry as a browser IIFE and
loads it in a VM with Node globals, WebAssembly, fetch and text codecs absent. It checks root/
context identity against the direct entry and the exposed controls. `pnpm engine:js` builds
its declarations. The host entry retains all 78 runtime exports checked before the split.

## Canvas and image host ports

The `kgx-vm` condition also selects `@kgx/renderer-canvas/portable` and
`@kgx/renderer-native/portable`. These entries keep the canvas, terminal and image surface
implementations in the script while loading no Skia binary or FFI library. Before rendering,
the host supplies `installCanvasBackend` and `installImageSampler`. Each port is installed once
per realm; repeated installation of the same object is allowed, replacement is rejected.
Canvas instances retain their backend through resize and nested `ownerDocument` creation.
Missing canvas initialization fails explicitly. Image decode failures still report a null
visual sample, preserving the existing unknown-contrast behavior and effect cleanup.

Ordinary host entries install the real implementations automatically: Skia/OpenGL via
`@kgx/renderer-canvas/node`, and optional, lazily loaded Skia image decoding via
`@kgx/renderer-native/node`. A VM host injects those ports rather than importing these entries
into the artifact. The future QuickJS C host must implement the same operations; it is not
verified by a Node VM test.

`@xterm/headless` also needs host timers, `navigator.userAgent`/`platform` metadata and a
`window` alias to the realm global before evaluation. These are compatibility facilities,
not a DOM. The VM probe supplies actual host metadata, timers, `queueMicrotask` and
`performance`, plus `window`/`self` aliases. It supplies neither Node globals nor text codecs,
fetch or WebAssembly.

`pnpm --filter @kgx/runtime check:ports --hardware` builds a browser IIFE, injects real host
ports and checks exact Skia RGBA, image decoding, resize/ImageData across realms, nested
canvases, ANSI truecolor/Unicode terminal painting, search and selection. `--hardware` adds
real OpenGL framebuffer clear/readback and PNG encoding (verified on macOS only). This is a
port boundary probe; the complete catalogue registry, services and protocol surfaces belong
to K9.1b2a3 and byte-level conformance to K9.1b2b–c.

## One-script catalogue runtime

`pnpm --filter @kgx/runtime build:bundle` generates `dist/runtime.bundle.js` and its metadata
in `dist/runtime.bundle.json`. It reads `bindings/catalogue.json`, checks format, package/name
coverage and duplicate names, and hashes its exact bytes with SHA-256. The generated registry
contains every catalogue component (currently 142 from UI, charts and terminal); service access
contains every catalogue service (currently 14). Unknown packages, duplicate names or a missing
component export fail rather than reduce coverage.

Bun builds a browser IIFE with `kgx-vm` conditional exports. Native binaries, FFI modules and
Node imports cannot enter the browser artifact. The only global API is
`KazumiGXRuntime`, with `metadata`, `createRuntime(ports)` and `createSession(ports)`. Before evaluation the VM host
provides the timers, platform metadata and compatibility facilities described above; the
artifact installs `window`/`self` aliases. `ports` supplies AppHost, canvas/image backends, a
native surface factory, outgoing messages and optional UI provider settings. AppHost's own
platform configures `@kgx/app`; service calls retain the catalogue whitelist.

The surface factory receives `(root, options, dispatch)` and returns
`{ renderer, update, dispose }`. The runtime creates the React root itself, composes native and
canvas content hosts, renders catalogue trees inside `KgxUiProvider`, and forwards native
events through the reconciler. Host events must start after the factory returns. React commits
and unmounts flush synchronously; host disposal follows React cleanup even if cleanup throws.
Creating the React root unsuccessfully also releases the host surface. Window changes go to
the host port; live protocol windows remain K9.1b4.

`pnpm --filter @kgx/runtime check:bundle --native` rebuilds and loads this actual artifact in a
VM without Node globals. It checks catalogue digest/metadata, platform service read and denial,
then renders and patches a button on the real native test renderer, clicks through native hit
testing, observes the VM component's protocol event and verifies unmount. Requests enter as
fragmented framed bytes and responses leave as framed bytes, decoded on the host; no decoded
object injection is used. It passed on macOS;
without `--native` the metadata/services check runs without claiming GPU evidence. This is the
first native smoke path; complete byte-level conformance, multiple simultaneous offscreen
roots and failure cases remain K9.1b2b–c. Node VM evidence does not verify QuickJS or Hermes.

## Streaming frames and asynchronous completion

`encodeFrame` and `FrameDecoder` use a four-byte unsigned big-endian payload length followed
by exactly one MessagePack value. The default payload limit is 8 MiB, configurable to an
integer from 1 to 2^32−1 bytes. Empty or excessive lengths fail before payload allocation.
The decoder retains at most one bounded incomplete payload, copies incoming partial data and
handles arbitrary splits or several frames in one chunk. A malformed payload, excessive
nesting, non-finite float or incomplete EOF fails terminally: subsequent input cannot resume
a damaged stream. Consumer exceptions propagate and stop later coalesced frames. Delivery is
synchronous; callers serialize `push`/`end` outside delivery callbacks.

`Runtime.whenIdle()` waits for in-flight ref and service calls and their message delivery.
Service errors still become protocol errors. Failure to deliver an asynchronous result is
observed immediately and rethrown by `whenIdle`, rather than becoming an unhandled rejection.
An EOF adapter must dispose subscriptions before waiting when an awaited listener could need
a reply that can no longer arrive; disposal releases these replies. This method does not wait
for animation or claim to flush GPU work. Disposal is terminal and idempotent: every listener
and root is released even if another destructor throws; errors are collected in AggregateError.
Reentrant requests during disposal are rejected. Unsubscribed, failed-registration and disposed
listeners ignore late callbacks, and failed registrations release their awaited replies.

`FrameSession` wraps the actual runtime with the same byte framing, synchronous input delivery,
EOF drain and forced disposal. Invalid input tears down roots immediately. Clean EOF releases
awaited listeners before waiting for in-flight calls and keeps output open for their final
results; forced disposal closes delivery immediately. The artifact's `createSession` takes
byte `send`, optional `maxFrameBytes` and the same host ports as `createRuntime`.

## Stdio and the headless launcher

`@kgx/runtime/stdio` exports `serveStdio(input, output, createEndpoint, options)`. It owns the
two streams and endpoint. Output is ordered, copied and bounded (16 MiB and 1024 queued frames
by default, including the in-flight write); only one write is in flight, and its callback
provides backpressure. Queue overflow, stream error or premature close fails the channel.
A drain/shutdown deadline defaults to 30 seconds and is configurable; waiting for input has no
idle timeout. Endpoint, monitor and queue listeners are cleaned even when a sink suppresses
close events. Completion monitors are registered before any stream destruction, including
Node stdout's unusual reset of `destroyed`/`closed` flags after close.

`@kgx/runtime/node` loads the built artifact with host facilities and directs all VM console
output to stderr. The core package entry remains Node-free; Node loading/streams are explicit
subpaths. Runtime bundle/launcher dependencies are regular workspace dependencies, not hidden
development-only requirements. Build declarations include Node types for the `src/node` entry
points; the browser bundle and VM execution still reject reliance on Node globals.

After `pnpm build` and `pnpm --filter @kgx/runtime build:bundle`, launch with
`node packages/hosts/runtime/dist/node/launch.js --headless`. This is the K9.1b2 verification
launcher, using real native test surfaces, not the future live-window sidecar. Initial width
and height are positive integers up to 8192. Offscreen surfaces cannot change window chrome or
size; update requests return an explicit error and hello does not advertise `windows`.
Injected bundle hosts opt in with `windows: true` only when their surface factory implements
live windows. Existing generic `Runtime` consumers retain their default window capability.

Bundle creation registers platform capabilities from the injected AppHost in the VM registry.
The browser-safe `hostCapabilities` snapshot is shared with every host adapter, including file
open/save support. A registry initialized in the host realm is not assumed visible in the VM.

`pnpm --filter @kgx/runtime check:stdio` rebuilds and spawns actual native child processes. It
checks binary-only stdout, catalogue mount/patch, service/ref responses, unsupported offscreen
updates, clean EOF, malformed/truncated input with exit code 1 and argument errors. macOS passed;
other platforms and multiple simultaneous offscreen roots are not verified by this probe.
The macOS CI job runs it alongside the framed bundle probe. Remote CI has not been run here.
Host operations that cannot be cancelled may outlive a forced session disposal; late results
are suppressed, while a drain timeout is reported as failure, never successful completion.

## Independent native test-renderer owners

`TestKazumiGXRenderer` no longer replaces one thread-local active application. Each instance
owns an opaque state id in a thread-local pool of native `VisualTestAppContext` applications,
windows and views. An update takes a local Rc lease and releases the pool borrow before
entering KGX, so releasing an owner cannot invalidate another renderer or destroy an active
lease. Explicit `dispose` and native finalization release that owner's slot. Entity handles
and input handlers are cleared while their App is still alive.

`TestRenderer.dispose()` is idempotent. GPU work and mutations reject disposed owners;
retained-tree queries remain usable for postmortem assertions. `createTestRoot().unmount()`
synchronously unmounts React and then releases its owned native context, even on cleanup
failure. The low-level `createRoot(renderer)` keeps caller ownership unchanged and permits
remounting on the same live renderer. Event simulators stop dispatching/painting if a callback
closes its own owner; an explicit later GPU operation still reports disposal.

`cleanupTestRoots()` provides deterministic fixture teardown using weak renderer ownership;
it does not keep unreachable owners alive. Engine Vitest runs it after each test. Older tests
that omitted explicit unmount used to rely on creation of the next renderer implicitly
replacing the previous singleton; that behavior is incompatible with simultaneous roots.
No assertions, frame-loop timeouts or platform guards are relaxed by fixture cleanup.

`pnpm --filter @kgx/react check:instances` uses real native renderers with overlapping element
ids, different sizes/colors and decoded RGBA samples. It checks independent retained/painted
trees, bounds, hit tests, test clipboards/clocks, middle-owner disposal from a click callback,
surviving sibling frames, reopen after all owners close and fixture cleanup. macOS evidence
does not verify Windows, Linux or legacy GPU behavior. Direct GC-finalizer timing is not
asserted by this explicit-disposal probe. Multiple protocol roots and full component/service
byte conformance remain K9.1b2c2–3.

## Values from host realms

Host ports can return ordinary records or byte arrays from another JavaScript realm. Shared
intrinsic-brand guards accept those values without treating class/event instances as records.
Foreign record prototypes must be a realm's ordinary Object prototype; constructor getters
are not invoked, and byte identity uses the intrinsic typed-array tag rather than a spoofable
`Symbol.toStringTag`. DataView, signed/clamped views and proxies are not protocol bytes.

`toValue` clones records with null prototypes, keeps `__proto__`/`constructor` as ordinary keys
and normalizes foreign byte arrays into the current realm. Both codecs carry the same data;
MessagePack refuses non-record classes. JSON first validates/projects values, then creates
binary tags before stringify, so Buffer and custom byte-array JSON hooks cannot change the
wire data. Non-finite numbers and other non-data values fail rather than becoming null or
empty records; top-level undefined is normalized to null like MessagePack.

The actual stdio child probe reads `clipboard.support` across the Node/VM boundary. It exposed
a failure where every host support record was rejected as non-data; it now receives the real
unsupported-status DTO. Realm/codec tests also cover nested bytes, classes, hooks, forged tags,
wrong views and prototype-looking keys. These are Node VM checks; the actual QuickJS/Hermes
bridges must repeat the same contracts when implemented.

## Not yet

Full native framed-byte conformance (K9.1b2c), QuickJS-ng behind `kgx_c` (K9.1b3), and
connecting protocol roots to native windows (K9.1b4). The native engine already supports
multiple windows, programmatic close and owner notifications; see `windows.md`. Binary attachments and shared memory for large payloads come with the
measurements in K9.1e.

## Framed native conformance

`pnpm --filter @kgx/runtime check:conformance` rebuilds the actual browser bundle and drives
its VM session through fragmented/coalesced MessagePack frames. Two simultaneous GPU-backed
roots reuse node IDs while keeping text, hit tests, events and patches independent. Coverage
includes all patch operations, atomic rejection and sequence reuse, ref method success and
denial, service DTOs and calls, subscriptions, awaited replies, unmount/reopen and EOF.
Explicit memory clipboard/launch/lifecycle ports prove transport and lifetime, not physical OS
service behavior. Invalid React children produce a render error; a later patch recovers.

The probe decodes real native screenshot PNGs at full physical resolution (the observed
Retina host renders 800×480 for a 400×240 logical surface). Exact RGBA comparisons show that
rejected patches leave the frame unchanged, accepted patches change it, and patching/closing
one root leaves its sibling unchanged. Pixel invariants are measured before pointer input on
the sibling; hover/spring animation is exercised separately by the event tests, not compared
to a pre-interaction image. Native clocks are paused. Failure screenshots remain in the
reported temporary directory; successful runs remove their evidence.

Malformed frames release both GPU owners and subscriptions, unblock an awaited before-quit
listener and suppress late callbacks. An injected first-port cleanup exception must still
release the second owner; repeated disposal must not release either twice. The probe checks
empty retained trees and rejects GPU access after disposal. macOS passed; Windows, Linux,
legacy Windows, QuickJS/Hermes and remote CI are not verified by this evidence. It exercises
representative catalogue components and protocol boundaries, not every visual state of all
142 components. The macOS CI step runs this probe independently of the unit suite.

## Catalogue union props

Format 1 now has an additive optional `components[].variants` field. A union component retains
its complete alternatives there: props, events, slots, ref methods, TypeScript-only fields and
availability. Literal/enum props identify discriminants; required fields remain required in
their branch. Non-union component output is unchanged. The flat compatibility view retains
common fields and includes branch-only values as optional unions. Conflicting callback
payloads or different prop channels require the complete variant rather than a guessed flat
signature. Full cross-language availability requires every declared variant to be portable;
coverage reports include required TypeScript-only fields from each branch.

This fixes `KgxChart` previously losing `series`, `circular` and other non-common data fields
when the extractor read only the properties shared by every TypeScript union member. The
registry/bundle still consumes format 1 component names and services, so no runtime wire
message changed. Existing static language bindings do not consume this metadata; generated
language builders remain K9.1c–d and must enforce the complete variant requirements.

`pnpm --filter @kgx/runtime check:charts` rebuilds charts and the VM bundle, then verifies nested
`KgxChart` data through the real byte/native Canvas/Skia/GPU path in dark/light modes: exact
RGBA, independent 3200/4800 hover values, invalid-data recovery and owner cleanup. Unit/painter
tests cover single-series compatibility, ring totals, IDs, strict ring-gap hit tests, hidden
slices, automatic/explicit geometry, palettes and SVG readback. Remote CI and other platforms
are not established by the local macOS result.
