<!-- SPDX-License-Identifier: Apache-2.0. -->

# Portable file dialogs

`AppHost.dialogs` keeps its OS-path API. Its optional `files` child provides the portable
import/export API; `fileDialogs(host)` supplies typed unsupported services for older custom
adapters. Opening and saving have separate `Support` values and capability names `files.open`
and `files.save`.

The distinction matters for the web: a
[browser file picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker)
returns handles, rather than an application's unrestricted filesystem paths. Returning a file's
name as if it were such a path would give callers an unusable value.

`open(options)` reads explicitly selected files as `{ name, bytes: Uint8Array }[]`. `save(options,
bytes)` copies input at invocation, asks for a destination, writes the snapshot and returns its
name after the write completes. Null means cancellation; a picker, permission or I/O error
rejects. An empty file is a valid zero-length byte array. Data is held in memory, without a
streaming or crash-atomic-write guarantee.
Native I/O errors retain backend diagnostics, which may include the selected path.

The native adapter has independent open/save pickers; an absent save provider does not disable
opening files. Native and Electron share `src/native/files.ts` for filesystem I/O. Only those
engine entries import Node filesystem code; the root entry exports browser-safe contracts.

Electron's main process owns the pickers and filesystem. Its fixed `files.open` and `files.save`
operations validate arguments; save accepts a `Uint8Array`, rather than strings, objects or
arbitrary paths. Results cross the preload as names and copied bytes. Its description includes
optional file-support metadata: an older renderer ignores it; a new renderer with an older
description reports file operations unsupported. Existing path operations and service names
retain their meaning.

Verification covers native and serialized Electron adapters with real disposable files,
binary and zero-length data, cancellation, missing files, write errors, independent support,
malformed IPC, old adapters/descriptions and payload mutation while the picker is pending.
The Electron verification window additionally moves binary bytes through the actual isolated
preload and verifies their saved contents in main. Its pickers select only task-owned files;
actual native panels remain a separate manual check. Browser/mobile implementations are the
next K9.2c slices, and Windows/Linux runs remain unverified.

## Browsing a volume

`FileBrowser` renders a supplied tree. `FileManager` connects the same views to a
`FileSystemAdapter`. Studio uses `createMemoryFileSystem` for a disposable volume. To use a
local or remote volume, keep one adapter instance per volume and pass it as `fileSystem`.

- Provide `rootId` and `list(id, { signal, query })`. Return the root-to-directory path
  including the requested directory, plus its entries. Use stable, unique IDs. A directory
  can provide `childCount` before its children are loaded. Virtual collections can return
  physical `ancestors` for the path bar.
- Declare supported actions in `operations` and implement `execute`. Return the changed
  entry, or `null` when there is no result. Enforce permissions and name conflicts in the
  adapter. Reject failed requests and honour cancellation. A read-only adapter can omit
  both properties. `open` handles external launches and `subscribe` invalidates listings.
- Use `fileTagColors` for palette-backed markers. Omit a tag's colour to show a hollow
  circle. The first coloured tag determines the folder cover. Only nonempty folders show
  the paper insert.

For a different application, `SidebarLayout` accepts navigation sections, a header, a
footer and a toolbar callback receiving the compact sidebar toggle. The optional
`sidebar.backdrop` accepts a host sidebar material from `@kgx/platform-materials`.
The sidebar updates its width and appearance and disposes the material on unmount.
Use `true` when the parent already owns the backdrop. Reduced transparency uses a solid fill.

## Choosing files

`FileChooser` shows the same volume as a dialog: files or a folder to open, or a place and a name
to save under. It asks before a file is written over, and filters take kinds of files. On YuzuOS
Files answers for the portal of the desktop (`apps/yuzuos/src/services/portal.ts`), so programs of
other toolkits get this dialog too. `share/xdg-desktop-portal` belongs into the data folder of the
system: `portals/*.portal` and `yuzuos-portals.conf` tell the portal who answers. The dialog is a
window of its own; it is not tied to the window of the program that asked.
