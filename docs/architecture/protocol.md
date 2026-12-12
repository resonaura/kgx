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

## Not yet

The runtime bundle and a byte transport (K9.1b2), QuickJS-ng behind `kgx_c` (K9.1b3), and
windows on the native engine (K9.1b4: the engine opens one window per process today, and only
the user closes it). Binary attachments and shared memory for large payloads come with the
measurements in K9.1e.
