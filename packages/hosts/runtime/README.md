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
