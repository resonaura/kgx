<!-- SPDX-License-Identifier: Apache-2.0. -->

# Web app host

`@kgx/app/web` implements the renderer-neutral `AppHost`. Its entry and `/web/worker` load
outside a browser without accessing window globals at module load. Creating a host does not
prompt, create DOM nodes, register a worker or persist data. `WebEnvironment` is an optional,
typed browser boundary for embedding and tests; the default uses the current window.

| Service                          | Browser implementation                                                    | Unsupported boundary                                                              |
| -------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Clipboard                        | Secure-context `Clipboard.read()` and `writeText()`; text/plain blobs     | Missing read/write API or insecure context                                        |
| Notifications                    | Window Notification or explicitly supplied service worker                 | Missing API, insecure context, incomplete worker API, nonconstructible window API |
| Appearance                       | matchMedia color scheme and change events, modern or legacy listener pair | Missing complete listener API                                                     |
| File import                      | File System Access open picker, otherwise attached file input             | Neither picker nor document                                                       |
| File export                      | File System Access save picker and writable stream                        | Missing picker or insecure context                                                |
| Window, OS paths, secure storage | Typed unsupported services                                                | No full desktop chrome, OS paths or OS keyring in this port                       |

Support means an API is available. It does not promise permission or successful delivery.
Permission failures propagate; there is no localStorage substitute for a keyring and no download
fallback that reports a completed write without evidence.

## Files and activation

Call file operations directly from a user interaction. File System Access pickers require a
secure context and transient activation. A picker `AbortError` means no selection and maps to
`null`; the API can use the same error for cancellation and a browser safety veto, which this
adapter cannot distinguish. Other picker errors and all file read/write errors reject.
See [open picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker)
and [save picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker).

Import reads complete files into memory. The input fallback supports multiple files and the
modern `cancel` event, rejects concurrent choosers, and removes its node/listeners after
completion or disposal. An outstanding chooser rejects on host disposal. Older browsers without
the cancel event have not been verified. Neither route returns arbitrary OS paths or handles.

Export snapshots bytes before awaiting selection, supplies the suggested filename and normalized
extension filters, writes and closes the stream, and aborts after failure. An abort failure is
preserved together with the original error. Native title, default directory and button labels
have no direct browser equivalent. See also [portable files](files.md).

## Notifications and lifecycle

`notify()` requests permission only when necessary. Concurrent calls share a pending permission
request. Input data and app identity are captured before awaiting it; dismissal or disposal cannot
resurrect a pending window notification. Tags are namespaced with the app id. Constructor
notifications await `show`, reject `error`, fan out clicks, and close on replacement/disposal.
Constructor action buttons are omitted because the browser API requires persistent notifications
for them ([Notification constructor](https://developer.mozilla.org/en-US/docs/Web/API/Notification/Notification)).

For persistent notifications, the app passes its registration plus `navigator.serviceWorker`.
The host neither registers nor replaces a worker. `bindWebNotificationWorker(self, appId)` handles
only this app's tagged notifications, closes clicked notifications, and uses `waitUntil` while
forwarding responses to existing controlled window clients. The page accepts responses only from
its registration's active worker and matching app id. See
[notificationclick](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerGlobalScope/notificationclick_event).
There is no cold-start/openWindow policy here; that belongs to app lifecycle and deep links.
Worker notifications survive page-host disposal; its page message listener is removed.

## Evidence

Unit tests run all eight shared conformance checks with constructor, worker and insecure
environments, plus binary I/O, permission failures, cancellation, mutation races and cleanup.
They do not prove OS notification delivery or a device/browser matrix.

`pnpm --filter @kgx/app check:web` bundles browser entries and runs Chromium in the pinned Electron
runtime with no preload or Node integration. A fresh profile, isolated session and loopback server
avoid personal browser state. CDP supplies a task-owned binary file to a real HTML input. An
injected save selection supplies a real origin-private handle, proving actual stream commit/read
back, not a native save panel. Other probes exercise real Clipboard APIs, matchMedia changes,
session-denied notification permission and actual service-worker response transport with a
simulated click. A screenshot and logs remain in the printed temporary artifact directory.
Clipboard formats are restored only if the task's marker still owns the clipboard.

NOT VERIFIED: OS picker interaction, successful OS notification delivery/clicks, cold starts,
Firefox/Safari, Android/iOS and older browser cancellation behavior. These limits must remain
explicit when reporting K9.2c2 coverage.
