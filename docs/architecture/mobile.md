<!-- SPDX-License-Identifier: Apache-2.0. -->

# Mobile app host

`@kgx/app/mobile` adapts the same `AppHost` to Expo SDK 58 and React Native on iOS/Android.
The app passes its actual modules through typed ports. No runtime lookup or native module
import occurs from the root or mobile entry. A missing module reports unsupported with an
installation/binding reason. The async factory checks SecureStore availability without accessing
stored secrets; probe errors propagate. Platform/version come from React Native Platform.

## Services

Clipboard checks `hasStringAsync` before reading, preserving absent versus empty text as far as
the native backend reports them. Failed writes reject, including a false result. Platform paste
permission behavior remains Expo's; the adapter does not turn backend failures into empty text.
See [Expo Clipboard](https://docs.expo.dev/versions/latest/sdk/clipboard/).

SecureStore uses the app id as `keychainService` and encodes both app id and account into an
ASCII key. This prevents collisions across apps and supports arbitrary account strings without
Node, Buffer or TextEncoder. Operations on one account are serialized; deletion reads existence
and returns a boolean. This is not an atomic transaction against other processes. Native store
errors propagate, with no plaintext fallback or silent size truncation. Large values can be
rejected by the OS ([Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)).

Appearance fans React Native events out through one subscription and removes it when the last
listener leaves or the host is disposed. Unknown/null schemes are not guessed: reads reject and
events without a light/dark scheme do not emit a fabricated value. Desktop chrome and OS-path
dialogs are unsupported; portable files use document-provider access instead.

## Files

Import uses `DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true })` and the selected
URI's `File.bytes()`, returning independent binary snapshots with original display names.
Explicit picker cancellation is null; permission/read failures reject. The cache copy permits
immediate reading ([DocumentPicker](https://docs.expo.dev/versions/latest/sdk/document-picker/)).

The SDK 58.0.17 `File.pickFileAsync(options)` implementation catches every exception as
cancellation, so it cannot preserve the port's error contract. This adapter deliberately uses
DocumentPicker instead. SDK sources, not a successful mock, established that choice.

Export asks `Directory.pickDirectoryAsync()` for a destination, rejects a filename containing
path separators/control characters, checks for an existing name, creates a file, snapshots
input bytes before awaiting selection, and resolves after `File.write()` completes. The actual
provider filename is returned. Only the SDK's Android/iOS picker-cancel codes map to null.
Other errors propagate; a failed write may leave a partial file. There is no crash-atomic or
concurrent-writer guarantee, and the adapter does not delete a possibly provider-owned file
after an error. See [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/).

Directory export cannot provide native save-panel rename/overwrite confirmation, title,
extension-filter UI, button labels or an arbitrary default directory. The app supplies a single
filename and the reader chooses the folder. Providers may assign a different filename. Operations
reject overlapping pickers and prevent a pending selection from starting a write after disposal.

## Notifications

`notify()` lazily prepares the app's channel on Android API 26+ before requesting permission. A pending
permission request is shared. Granted/provisional/ephemeral iOS authorization is accepted;
denials reject with `NotAllowedError`. No push token, remote service or exact alarm is involved.
The app owns its global Expo foreground handler: the host does not replace it. Success means
the scheduling API accepted the request, not evidence of OS display. SDK guidance:
[Expo Notifications](https://docs.expo.dev/versions/latest/sdk/notifications/).

ASCII app/tag identifiers scope scheduled requests, channels and action categories. Actions
become category buttons when that API exists, otherwise they are omitted as allowed by the
port. Responses must match both app data and the request identifier; default clicks omit
`actionId`. Calls snapshot inputs before permission awaits. Per-tag queues order replacements
and dismissal even while an earlier schedule is pending. Cancellation and dismissal both run;
their failures are preserved. Unsubscribing the last listener removes the native subscription.

Expo's scheduling promise can settle before the app-owned foreground handler presents the
notification. An immediate `dismiss()` can therefore dispatch both cancellation requests before
the notice enters the tray. The standalone Android probe observed this race; API-call ordering
alone does not prove it absent. Dismissing an already presented notice passed. Resolving the
in-flight presentation boundary remains tracked by K9.2c3b, without replacing the app's handler
or hiding native errors.

Disposal removes listeners and prevents queued calls from posting. Accepted notifications,
channels and categories persist so existing OS actions retain their definitions. Applications
with unbounded tags should manage category retention through Expo. Cold-start response routing
and app lifecycle belong to K9.2d.

## Evidence and native gate

Tests run all ten common checks for iOS, Android and missing modules, plus permission,
namespacing, binary, cancellation, mutation, ordering and cleanup cases. `verify/mobile.ts`
compiles actual SDK module objects against these ports and exports an explicit native suite
entry; it performs no checks at module load.

`pnpm --filter @kgx/app check:mobile` builds the package, then uses the SDK's Metro exporter for
both platforms in development and production, through public `/mobile`, `/testing` and root
exports. Bundles remain in a printed temporary directory. This verifies packaging/resolution,
not Hermes execution, keystore encryption, OS notification delivery or document-provider UI.

The native execution gate must exercise device/emulator file dialogs, empty clipboard behavior,
SecureStore persistence, notification delivery/actions and native lifecycle. Use a disposable
Android emulator or an isolated iOS test app; the explicit suite changes clipboard text and
creates task-owned secrets/notifications. A bundle alone does not satisfy this gate.

[Android probe instructions](../../packages/hosts/app/verify/android/README.md) reproduce a
private native APK build and real system UI checks. The API 30 arm64/Hermes run passed the ten
shared API checks, empty text, secret persistence across process restart, binary import/export,
appearance events, a notification action and teardown during a pending picker. The fast-dismiss
race above remains open. Expo Go's channel/cache-read failures did not recur in that APK.
iOS and physical-device permission behavior remain unverified.
