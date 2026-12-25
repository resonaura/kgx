<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# ADR 0011 — Applications of YuzuOS: bundles, a host contract, a registry and local databases

Status: **accepted** by the owner on 2026-12-24 (Phase 11). K11.1 is built.

## Context

The owner (2026-12-24) wants the programs of YuzuOS out of the shell: each a bundle with a process of
its own, one registry of all applications, data in SQLite, a full file manager, a Launchpad and a
search of the first class, and TextEdit. The same programs run on the page of the Studio. There stand-ins
are enough; the real system has to be of the highest standard.

What is there today (branch `feat/yuzuos`):

| Part                   | State                                                                           |
| ---------------------- | ------------------------------------------------------------------------------- |
| Processes              | `bin/yuzuos-program <name>` starts one per program, all from one `main.tsx`     |
| Services for a program | `AppHost` of `@kgx/app`: window, clipboard, dialogs, menu, secrets, conformance |
| Applications           | a parser of `.desktop` files, read once; no watcher, sizes or removal           |
| Notes                  | our own block editor; the whole library is one JSON text, saved after a change  |
| Calendar               | `Agenda` over events in memory                                                  |
| Files                  | `FileManager`: icons, list, columns, gallery, preview; disk with a trash        |
| Launchpad and search   | pages, folders, dragging and a filter; search by the names of apps and windows  |

## Decisions

### 1. Packages

A new group `packages/yuzu`, a layer between `hosts` and `apps`:

- `@kgx/yuzu-host` — the contract `YuzuHost`, its adapters (`/native`, `/web`, `/memory`) and one suite of
  conformance tests that each adapter has to pass.
- `@kgx/yuzu-registry` — bundles, manifests, sources, installing and removing.
- `@kgx/yuzu-data` — schemas, migrations and repositories.
- `@kgx/yuzu-search` — providers, ranking and the parsers of the instant answers; no React.

The programs move to `packages/programs/<name>`, and a build makes `Name.app` of each. `apps/yuzuos` keeps
the shell and gets the runner `yuzu-host`. `@kgx/desktop` keeps the shell alone.

`YuzuHost` **extends** `AppHost` and does not repeat it: `fs`, `settings`, `dock`, `ipc`, `registry` and
`associations` are new, and a service still says why it does not work. Menus stay with the
`applicationMenu` that `AppHost` has already. `db` comes in K11.4 together with its first adapter, since a
port that nobody implements proves nothing.

### 2. Bundles: the manifest is in `Contents/Resources`

`Contents/Yuzu.toml` breaks the signature. Tried with `codesign` on 2026-12-24: signing fails with "code
object is not signed at all, in subcomponent `Contents/Yuzu.toml`", since a file beside `Info.plist`
counts as code. With the manifest in `Contents/Resources/Yuzu.toml` the bundle signs and
`codesign --verify --strict` passes, also with `Contents/Linux/` in its place.

```text
AppName.app/Contents/
├── Info.plist
├── MacOS/       `yuzu-host` itself with runtime and engine, only in a self-contained build
├── Linux/       a launcher that runs the host of the bundle, or that of the system
├── Frameworks/  `Linux-x86_64/yuzu-host`, only in a self-contained build
└── Resources/   Yuzu.toml, icon.svg, AppIcon.icns, app/ (the built program)
```

Two builds: thin, which needs an installed `yuzu-host`, and self-contained, which brings runtime and
engine. `pnpm --dir apps/yuzuos build:whole notes calculator` makes the second kind: one executable by Bun
with the engine in it, for the system that it is built on. A host that lies in a bundle runs that one.

Without a shell a program runs alone (`src/host/alone.ts`): it keeps its settings itself, takes the menus
and the colours of the desktop around, and a second start gives its files to the first. Files and
Settings are parts of the shell and say so. Notarisation is not tried. The names of the foreign format stay in the reader of bundles and nowhere else.

### 3. Processes and IPC

The shell starts `yuzu-host <bundle> [files…]` and gives it a token of its own. The program connects to
`$XDG_RUNTIME_DIR/yuzu/shell.sock` (mode 0600) with the frames of `@kgx/runtime` (length and
MessagePack), and every message is validated. Menus, badges, progress, the theme, activation and "open
these files" go there. Other programs keep D-Bus. A program outlives the shell and connects again.

**A manifest is not a sandbox.** `permissions` say what a program wants, and the host checks them, but a
process of the person can still do what the person can. A bundle from elsewhere asks before its first
start. Isolation (bubblewrap with portals) is a stage of its own, and until then nothing claims it.

### 4. Registry

One service with sources (built-in bundles, `~/Applications` with bundles and AppImages, `.desktop`
files with Flatpak) and one state for Files, Launchpad, search and dock. Changes come by a watcher and are
gathered; sizes are counted in the background and cached by time of change. An archive is unpacked in a
folder beside its goal, checked for paths and links that lead out, and moved there by one rename. Built-in
bundles cannot be removed. Removing a system package goes through `PackageBackend`; the first is
PackageKit, which brings its own authorisation.

### 5. Data: SQLite with Drizzle

| Question                 | Drizzle                                         | TypeORM                                        |
| ------------------------ | ----------------------------------------------- | ---------------------------------------------- |
| Driver for `node:sqlite` | yes, and a proxy driver over any executor       | none found                                     |
| Schema                   | plain TypeScript values, types follow from them | decorators and `reflect-metadata`              |
| Migrations               | SQL files, so FTS5 and triggers are ordinary    | classes; virtual tables by hand                |
| Weight on a page         | a query builder                                 | the whole ORM, `sql.js` published without FTS5 |

**Drizzle**, over the built-in `node:sqlite`. It needs no native addon, and both
runtimes have it: tried with WAL, FTS5 over Cyrillic and the trigram tokenizer on Node 26.13 and Bun 1.4,
which starts the programs today
(both on macOS; Linux is to be tried in K11.4). The driver belongs to the 1.0 line, which was a release
candidate when this was written, so the version is pinned.

Rules of the native layer:

- WAL, `foreign_keys`, `busy_timeout`, `synchronous = NORMAL`, and `FULL` for a checkpoint at the end.
- A migration runs in a transaction, after a copy by `VACUUM INTO`. A database of a newer version opens
  for reading only.
- Queries run in a worker, so a frame never waits for the disk.
- Attachments are written to a file beside, synced, renamed, and only then named in the database; their
  name is their SHA-256. What no note refers to is removed later.
- Any process may write, one at a time; the others hear of it by IPC. Search opens databases for reading.

Repositories (`NotesRepository`, `CalendarRepository`, …) are the port that the programs see. A sync
provider stands behind the same port, so other sources come without a change to a view.

**Notes.** `body_json` is a document of the ProseMirror form, made from our blocks and back without loss.
Our editor stays: ProseMirror needs a DOM, and the engine has none. Markdown and plain text are written in
the same transaction, and FTS5 follows by triggers. A locked note has neither, and search never sees more
than its title. `notes.json` of today is read once, checked against the result, and kept as a copy.

**Calendar.** Times with their zone, `RRULE` with `EXDATE` expanded only for what is shown, `.ics` in both
directions, all with cases of daylight saving time.

### 6. The page: stand-ins over one virtual disk

No SQLite and no OPFS in the browser. The adapter of the page follows the owner's `rsnra-art`:

- one tree of nodes with a canonical image, into which the saved one is merged, so new built-in files
  come and those of the person stay;
- a version and migrations, nodes that are protected apart from their attributes, copies that never
  leave half a file, a trash that knows the first place, and undo by transactions;
- paths as on Linux, bytes of large files in IndexedDB and the tree beside them.

The repositories have a version in memory that is saved to this disk. The same conformance suite runs over
them, so a program cannot tell the difference. What cannot be there (packages, processes, mounts) is a
stand-in with believable data. A bundle that is dropped on the page is shown and never executed.

### 7. Search and AI

Providers answer in parallel with an `AbortSignal`; a late answer of an old query is dropped. Order:
match, then frecency per query, then the priority of the provider. The index is built in a thread of low
priority with folders to leave out.

The AI provider is off until the person sets an address. The key is in the secret storage and never in
settings. Notes leave the computer only after consent for that address, and locked ones never. Rates of
currencies are fetched only when conversion is switched on.

### 8. What the page must keep

Each step ends with `desktop.html` working on the DOM and on the engine, and with the walk through it as a
test. A program moves alone: first behind `YuzuHost` where it is, then into its bundle. The old way is
removed in the same step, so there are never two.

## Order

| Step   | What                                                                                 | Proof                                                    |
| ------ | ------------------------------------------------------------------------------------ | -------------------------------------------------------- |
| K11.1  | `YuzuHost`, conformance, the memory and page adapters, virtual disk                  | suite over both; walk on the page                        |
| K11.2  | Bundles, their build, `yuzu-host`, IPC; Calculator first, then the others            | a process per program; a crash leaves the shell; signing |
| K11.3  | Registry with four sources, installing and removing                                  | fixtures of each source; hostile archives                |
| K11.4  | `@kgx/yuzu-data`, Notes with migration of today's file                               | round trip; a crash during a write; search               |
| K11.5  | Calendar on data, `RRULE`, `.ics`                                                    | cases of RFC 5545; time zones                            |
| K11.6  | Files: operations with conflicts, trash with return, tags, tabs, info, `FileChooser` | real folders in a temporary home                         |
| K11.7  | `Applications` in Files, preview by Space, opening with                              | walk; every source                                       |
| K11.8  | Launchpad on the registry with a saved arrangement and removal                       | walk by keys and by pointer                              |
| K11.9  | Search: index, frecency, layouts of keyboards, answers, actions, preview             | table of queries; time to the first answer               |
| K11.10 | Search: creating notes, events and timers; providers of bundles; AI                  | a server of the test in place of a model                 |
| K11.11 | TextEdit, and the ways between all programs                                          | walk through every link                                  |

## Consequences

- Real Linux is needed before "done": Flatpak, AppImage, PackageKit, mounts and the portal can be
  tested here only against stand-ins. Until a run on such a computer each stays "not verified".
- A process per program costs memory. K11.2 measures it, and decides on a common runtime from numbers.
- Export to PDF needs a printer of pages that KGX does not have; it is the last item of K11.11.

## Not chosen

- **SQLite on the page.** A second driver, a worker and headers of the server, for data that are a demo.
- **D-Bus for our own programs.** The menu and progress would need new interfaces, and it is not there
  on other systems. It stays for foreign programs.
- **One process with many programs.** Less memory, but one fault ends them all.
