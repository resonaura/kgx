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
