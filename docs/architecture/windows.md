<!-- SPDX-License-Identifier: Apache-2.0. -->

# Native windows

K9.10a splits native window ownership from the rendering and interaction state that must
be isolated between windows. The parent task remains in progress until every slice passes.

On macOS the process owns one `kgx::ApplicationHandle` and one embedded AppKit platform.
Each native or embedded renderer holds its own window slot. The application's close observer
empties the matching slot, including when AppKit closes a window independently of JavaScript.
The desktop core uses explicit quit: after the last window closes, `tick()` shuts down the
application and returns `false` to the host. This lets JavaScript notify the final window
owners and unmount React before exiting; AppKit's `terminate:` would kill the foreign process
first. `setKeepRunning(true)` keeps the application alive while it has no windows.
Windows and Linux retain their existing application and UI thread per renderer; execution of
several windows there has not been verified.

`@kgx/native/runtime` drives one process-wide frame scheduler. macOS pumps the application
once per turn, checks each window's slot, and retains a driver after the last window closes
until the application quits. Other desktop platforms tick each renderer. Explicitly stopping
a loop cancels it; observing a closed window reports closure once. A void return from `tick`
continues the loop for compatibility; only `false` means termination.

`@kgx/react`'s imperative `openWindow(node, options)` creates a separate renderer and React
root. Its handle can replace the tree, change title, focus, minimize or request closure.
`closed` resolves after unmount and synchronous close listeners; one failing listener is
reported and does not prevent others from running. Module state and stores are shared in
process. Independent roots do not inherit React context; the declarative `Window` API in
K9.10b is still outstanding. A failed font registration closes the newly created window.

Completed-frame snapshots belong to their renderer, so querying text, highlights or bounds
cannot read a different window's last paint. Internal selection, link presses, highlight
ordinals and current/previous paint logs also belong to the window (K9.10a2b). Scroll ownership
is isolated by K9.10a2a.

`pnpm --filter @kgx/react check:windows` opens three real macOS windows, checks each painted
label, closes one from code, repaints the others, opens another window and closes it through
AppKit's `performClose:` path, and checks React effect cleanup, including the final windows.
A parent process verifies
that assertions finish, no error is logged, and the child exits successfully after closing
its final windows. The same probe checks the scroll, paint and menu cases below. Other
operating systems and the embedded host still require runtime verification.

## Scroll ownership

Each `KazumiGXView` owns its numeric scroll handles, virtual-list states, pending list scrolls
and named `ScrollRegistry`. Build contexts and paint callbacks share that registry explicitly;
there is no process/thread singleton selecting whichever window rendered last. Native N-API,
embedded, WASM and GPU test-renderer paths read or mutate the intended view. Queued list
scrolls are consumed after that view's child splice, and a different window cannot overwrite
or drain them. The native event behavior and initial-frame-only forced refresh are preserved.

The production probe creates two windows with the same host ids and `scrollId`, paints the
neighbor last, drives numeric scrolling and concurrent list queues, checks separate offsets
and live scroll-bound geometry, rejects missing ids, and closes one owner before driving the
remaining one. This reproduces the old implementation's first-window scroll failure and passes
with the per-view state. Selection and cache pixel tests are described below.

## Paint and interaction ownership

`Window::local_state<T>()` supplies typed, persistent state owned by that window. Bounds logs,
text runs, selection-start regions, link presses and highlight ordinals use it explicitly;
callbacks and cache checkpoint/replay operations receive their owning window. The storage
outlives individual cached elements and is dropped with the window. No thread-local selector
chooses the most recently painted window. Native, embedded, WASM and GPU test-renderer
queries use the owning window or its completed-frame snapshot.

The regression originally selected `BBBBBravo` from the first window displaying `AAAAAlpha`
after its neighbor painted. `verify/paint.ts` now checks both selection directions, rejects
a mouse press in one window followed by release in another, and verifies each link callback.
Mixed retained/native text in each window has its own active highlight index over alternating
frames. Cached text snapshots remain separate. Full-render and cached-replay captures must
match exact decoded RGBA pixels in both windows, and replay counters must prove that the
comparison actually exercised a cached subtree. Failed captures are retained in a printed
temporary directory; successful captures are removed.

Native screenshot capture now draws a fresh frame before reading it. It follows the normal
incremental policy, refreshing fully only on the initial frame or when incremental rendering
is disabled. The old path could read the previous frame and queue a forced refresh instead.
The shared capture helper is wired for macOS and Windows; only macOS execution is verified.

## Window actions without element focus

The native root div was a child dispatch node of the root view. With no focused element,
keyboard and menu dispatch starts at the root view, so actions attached only to that div were
unreachable: `cmd-w` did nothing and AppKit disabled the window menu items.

`Window::on_window_action` registers on the owning window's root dispatch node during paint.
Native macOS window commands use an uncached root paint hook to install these handlers each
frame. A focused descendant can consume an action first; propagating it lets the root handle
it. No host element is focused implicitly, and the handler operates on its dispatching window.
Root registrations must live outside independently cached subtrees; the full root dispatch
tree carries them if the whole root is replayed.

The native probe asserts null host focus, injects `cmd-w` through the production window input
path, and checks only its target closes. A separate active window with null host focus uses
real AppKit menu validation over alternating frames: Close Window, Minimize and Zoom stay
enabled, and invoking Close Window closes only that window. This verifies injected engine
input and AppKit menu dispatch; physical keyboard delivery and shortcut menu flashing remain
NOT VERIFIED and belong to the broader K9.12 work.

## Empty application and reopen

The production React probe first opens one window, enables keep-running and closes that sole
window through AppKit. It awaits the close owner and React effects, lets the frame pump run
with no windows for 150 ms, and verifies a live application tick with no remaining window
handles. It then opens the three main probe windows in the retained application and restores
the default last-window quit policy. Their final closure still cleans up every owner and ends
the child process normally. This is real macOS lifecycle evidence for K9.10a3a, beyond the
shared-loop unit tests.

## Embedded ownership and disposal

The pure Rust host probe in native `examples/windows.rs` uses real
`EmbeddedKazumiGXRenderer` instances, with N-API and headless mode disabled. It checks three
simultaneous windows with overlapping ids, separate painted strings and bounds, selection
against a neighbor's last paint, surviving windows after an intermediate close, and a fully
empty application followed by reopen and normal final shutdown.

Dropping a renderer previously left its macOS window in the application. The explicit-close
probe passed, but adding an owner drop made final shutdown time out because the orphan stayed
open. This also affected C ABI `kgx_window_free`, which drops the same renderer.

Both native renderer destructors now dispose their own window before releasing their shared
wake-hook ownership. `ApplicationHandle::try_update` permits immediate disposal outside an app
update; if an event callback already borrowed the app, the handle is queued and drained before
and after AppKit pumping. The probe covers ordinary drop and dropping another window's owner
from a real embedded click callback. This keeps callback disposal from reentering a borrowed
app. A C handle must remain valid until every call using that handle returns; the test drops
a different window's owner from the callback. macOS lifecycle mutations and destruction run on the application's thread. The C ABI
signature is unchanged. `cabi/tests/windows.c` independently links the C ABI, opens three
actual AppKit windows, frees intermediate owners and checks native visibility, opens and frees
a fourth, then closes the final window through AppKit and observes `kgx_window_tick == 0`
before freeing its handle. This live C99 probe passes on macOS.

## Verification (2026-12-12, macOS arm64)

| Result | Command                                                                                                                                     | Evidence                                                                                                                |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| PASS   | `nice -n 10 node scripts/cargo.ts crates/engine/packages/native build --release --lib --features test-support,kgx_platform/runtime_shaders` | Release binding built and used by the probes.                                                                           |
| PASS   | `pnpm engine:js`                                                                                                                            | Native JS and React declarations/builds.                                                                                |
| PASS   | `pnpm engine:test`                                                                                                                          | Native JS: 30 passed; React: 554 passed.                                                                                |
| PASS   | `pnpm --filter @kgx/react check:windows`                                                                                                    | Labels, scrolling, selection, links, highlights, replay pixels, no-focus input/menu actions, closure, cleanup and exit. |
| PASS   | `pnpm check`                                                                                                                                | Typecheck, lint, format, architecture; 785 tests passed, 6 skipped.                                                     |
| PASS   | `git diff --check`                                                                                                                          | No whitespace errors.                                                                                                   |

The probe sources also passed strict checking from `crates/engine/packages/react`:
`pnpm exec tsc --noEmit --allowImportingTsExtensions --module NodeNext --target ES2022 --strict --skipLibCheck verify/check.ts verify/macos.ts verify/windows.ts verify/scroll.ts verify/paint.ts`.

The checkout pins Rust 1.98.1, unlike the older engineering brief's 1.97.1; the toolchain
configuration was not changed. The release build succeeds with existing `rust-objcopy`
missing-`libLLVM.dylib` stripping warnings, dead-code warnings and a future-compatibility notice
for `block`. No dependency, linker or compiler configuration was changed to hide these.

Broader component interaction beyond the tested cases and Windows/Linux/legacy runs
(K9.10a3c) remain NOT VERIFIED. The original no-focus `cmd-w` failure is reproduced and fixed in a2c; the
AppKit close-button path also passes. The parent K9.10a remains in progress; completed slices await owner review in `docs/plan/done.md`.

The native changes also pass compile checks (runtime execution there remains NOT VERIFIED):

- `nice -n 10 node scripts/cargo.ts crates/engine/packages/native check --release --lib --no-default-features --features embedded-host,kgx_platform/runtime_shaders`
- `nice -n 10 node scripts/cargo.ts crates/engine/packages/native check --release --lib --target wasm32-unknown-unknown --no-default-features`

The pure highlight/search Rust suite passed all 37 tests with window-owned ordinal storage:
`nice -n 10 node scripts/cargo.ts crates/engine/packages/native test --release --lib --features test-support,kgx_platform/runtime_shaders text::search::tests`.

K9.10a2c's focus and propagation test passes:
`nice -n 10 node scripts/cargo.ts crates/engine/runtime/crates/kgx test --lib --features test-support,kgx_platform/runtime_shaders window::actions::tests`.
It checks no-focus dispatch, a focused child's consumption, explicit propagation to the window
and dispatch after blur. The first invocation without `kgx_platform/runtime_shaders` failed
because this machine has no `xcrun metal`; the command above uses the existing runtime-shader
feature. Existing Cocoa deprecation warnings remain.

The real Rust embedded host and C ABI host also pass on macOS:

- `nice -n 10 node scripts/cargo.ts crates/engine/packages/native build --release --example windows --no-default-features --features embedded-host,kgx_platform/runtime_shaders`
- `target/release/examples/windows` — independent paint/bounds/selection, explicit closure,
  ordinary owner drop, another owner's drop from a click callback, empty-app reopen, final exit.
- `nice -n 10 node scripts/cargo.ts crates/engine/packages/cabi build --release --lib`
- `cc -std=c99 -Wall -Wextra -Werror -I crates/engine/packages/cabi/include crates/engine/packages/cabi/tests/windows.c -L target/release -lkgx_c -lobjc -Wl,-rpath,/Users/resonaura/kgx/target/release -o /tmp/kgx-c-windows`
- `/tmp/kgx-c-windows` — live C ABI ownership, native visibility and final shutdown.

The C ABI lockfile adds the native package's existing `objc` dependency edge; no dependency
version was upgraded. Its previously stale lockfile is now consistent with the native manifest.

The embedded update guard also passes its busy-callback/recovery unit test:
`nice -n 10 node scripts/cargo.ts crates/engine/runtime/crates/kgx test --lib --features test-support,kgx_platform/runtime_shaders app::embedded::tests`.
A busy attempt does not invoke the callback; a later update works normally. C ABI lockfile
resolution passes `node scripts/cargo.ts crates/engine/packages/cabi metadata --locked --offline --no-deps --format-version 1`.
