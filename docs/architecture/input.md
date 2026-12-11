# Platform text input

The engine's `InputHandler` and `EntityInputHandler` expose text, UTF-16 selection,
composition and optional text-assistance preferences. `ElementInputHandler` forwards a
view's methods; `PlatformInputHandler` provides the platform-facing adapter.

## Assistance preferences

`TextInputConfiguration` contains `autocorrect`, `autocapitalize`, `suggestions` and
`input_action`. Its default disables assistance and leaves the action-key presentation
unspecified. Existing handlers inherit that default.

Each draw queries the installed input handler. `Window` forwards a configuration to
`PlatformWindow::set_text_input_configuration` only when it changes. Losing the input
handler restores the default. A platform error is logged and invalidates the cache:
some attributes may already have changed, so the next draw must reapply even a value
that matched the previous successful configuration.

The browser backend maps preferences onto its private textarea: `autocorrect`,
`autocapitalize`, `autocomplete`, spellcheck and `enterkeyhint`. Updating preferences
does not write the textarea's value or selection and does not change focus. Native
backends retain their existing assistance policies; the new attributes are currently
implemented by the browser backend. These are Rust engine contracts; the JavaScript
host does not yet expose assistance preferences as input props.

## Browser IME context and selection

`text_input_editable_range` optionally bounds the UTF-16 region mirrored to the browser
IME. `None` keeps the existing unbounded behavior. A selection crossing a supplied
boundary gets empty mirrored context. A text reader's adjustment to a surrogate boundary
must fit inside the region before its returned text can be placed in the textarea.
This context limit complements the view's editing and read-only policies.

An IME edit is aligned against the current app selection, rather than a cached document
offset. Imports and direct insertions check the current editable region, including when
the region changed after the mirror was built. Existing context is reused only while its
text, boundaries and selection alignment still match the app.

Browser `selectionchange` is asynchronous. A sync that sees a selection preview waits
for its import instead of overwriting it. The import checks alignment and bounds, updates
the app, and reads the selection back before adopting the textarea state. A rejected or
unsupported import schedules a sync that restores the app state. Unfocused textareas do
not wait for an import that cannot arrive. Composition owns its own events and keeps the
ordinary mirror sync suspended until composition ends.

The touch-to-keyboard handshake remains `Window::request_text_input`; it runs within the
user gesture after KGX distinguishes taps from pans. The upstream viewport-based keyboard
visibility heuristic is not substituted for this gesture arbitration.

## Focus and pending chords

`Window::blur()` clears pending keystrokes even when focus is disabled. It retains its
existing signature. The app's window-update boundary schedules the pending-input
notification after the current effect cycle, when entity borrows have been released and
the window has been restored. The update boundary skips removed windows. Focus
changes and direct notifications consume the same pending flag to avoid duplicate work.

## Verification boundary

Engine contract tests live in `kgx/src/input/tests.rs`. Pure IME bounds/alignment/race tests
live in `kgx_web/src/ime_mirror/ranges.rs` and run natively with
`node scripts/cargo.ts crates/engine/runtime/crates/kgx_web test --no-default-features --test ime`.
The same helpers are compiled into the browser backend.

WASM compilation checks the web adapter. Native unit tests prove the contract and helper
logic; they do not prove browser event delivery, Gboard gestures, iOS keyboard reopening,
or native operating-system assistance. Those remain platform conformance checks (K8.9).
