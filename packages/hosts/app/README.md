# @kgx/app

One app source for every KazumiGX engine (ADR 0007): the host port with an adapter per engine,
platform info, and platform-specific files.

## Host port

`AppHost` has the same services on every engine: `window`, `clipboard`, `notifications`,
`dialogs`, `secureStorage`, `appearance`, `lifecycle`, `instance`, `launch`, `applicationMenu`, `tray` and `power`. Each reports `support`; when a service is unsupported,
its `reason` says why and every call throws `UnsupportedError` naming the service, OS and engine.
Services never quietly do nothing.
Dialog `support` describes its OS-path methods; portable file operations have their own support.

```ts
import { createNativeAppHost } from '@kgx/app/native';

const app = createNativeAppHost({
  renderer,
  appId: 'dev.example.notes',
  appName: 'Notes',
  desktop: await import('@kgx/platform-desktop'), // the save panel and the OS keyring
});
if (app.clipboard.support.supported) await app.clipboard.writeText('Hello');
await app.secureStorage.set('account', token); // the OS keyring, under the app id
```

The native adapter builds on the KazumiGX renderer and, for the save panel and the OS keyring,
on `@kgx/platform-desktop` (with `@napi-rs/keyring` installed), which the app passes in: a module
the app imports stays in `bun build --compile` executables, where nothing can be looked up at run
time. Without it, dialogs and secure storage report what to pass. The adapter registers what it
supports with `platform.has()`. The engine does not report the system appearance yet, so
`appearance` is unsupported there.
The Electron, web and Expo adapters are described below.

### Quitting, single instance and launch requests

```ts
const app = createNativeAppHost({ renderer, appId, desktop, schemes: ['notes'], title: 'Notes' });
if (!(await app.instance.requestLock())) await app.lifecycle.quit(); // the first one has the args
app.launch.onOpen((request) => open(request)); // { kind: 'url', url } or { kind: 'file', path }
app.lifecycle.onBeforeQuit(() => saveDrafts()); // awaited, for 5 seconds at most
startFrameLoop(renderer, { onTerminated: () => void app.terminated() });
```

Requests the app was started with wait for the first `onOpen` listener. On Electron, call
`captureElectronLaunch(app, { schemes })` before `app.whenReady()` and pass it to
`createElectronMainHost({ launch })`; renderer code then uses the same three services. On the
native engine, initialize the renderer before creating the host. Its macOS open-URL/file events
are buffered from app initialization and use the same `launch` service; an older renderer without
`onOpenUrls` reports what to rebuild. Declare the URL schemes in the packaged app's
`CFBundleURLTypes` too. Design and limits: `docs/architecture/lifecycle.md`.

### Application menu, tray and power

```ts
app.applicationMenu.onSelect((id) => run(id));
await app.applicationMenu.set([
  { type: 'role', role: 'appMenu' },
  { type: 'role', role: 'editMenu' },
  {
    type: 'submenu',
    label: 'File',
    items: [{ id: 'new', label: 'New', accelerator: 'CmdOrCtrl+N' }],
  },
]);
await app.tray.set({ icon: pngBytes, template: true, items: [{ id: 'open', label: 'Open' }] });
app.power.onChange((event) => event === 'suspend' && pauseSync()); // also resume, lock, ac…
```

Menus are validated before anything is built: known roles only, plain accelerators, at most 64
items a level and four levels. Context menus are not a host service: `@kgx/ui` draws its own
`ContextMenu` on every engine. Electron supports all three, given `Menu`, `Tray`, `nativeImage`
and `powerMonitor` in `createElectronMainHost({ electron })`. The native engine fills the macOS
menu bar (`pnpm check:native` opens a real window); it has no menu on Windows and Linux, tray or
power events yet, and neither has the web. On Linux, Electron also serves the menu to global menu
bars over D-Bus when given `desktop: await import('@kgx/platform-desktop')`. Design: `docs/architecture/shell.md`.

### Portable file dialogs

Use `fileDialogs(host)` for file contents on every engine. `open()` returns snapshots of
explicitly selected files as `{ name, bytes: Uint8Array }`; `save()` snapshots its input at the
call, asks for a destination and resolves after writing completes. Both return `null` on picker
cancellation. I/O and permission failures reject. Files are read completely into memory; this
port is for import/export, without a streaming guarantee.

```ts
import { fileDialogs } from '@kgx/app';
const files = fileDialogs(host);
if (files.openSupport.supported) {
  const selected = await files.open({ multiple: true });
  for (const file of selected ?? []) importBytes(file.name, file.bytes);
}
if (files.saveSupport.supported) {
  await files.save({ title: 'Export', defaultName: 'notes.bin' }, bytes);
}
```

Opening and saving have separate support, also registered as `platform.has('files.open')` and
`platform.has('files.save')`. The native and Electron adapters use their existing pickers and
filesystem APIs. Electron validates arguments and copies binary data through the isolated
preload. File results contain names and bytes; native I/O errors retain backend diagnostics.
Existing `openPaths`/`savePath` are unchanged.
`dialogs.files` is optional for custom adapters made before this addition; `fileDialogs()`
returns typed unsupported services when it is absent. New clients accept older bridge
descriptions without file metadata. Browsers use the same names/bytes API below.

### Web

```ts
import { createWebAppHost } from '@kgx/app/web';
const host = createWebAppHost({ appId: 'dev.example.notes' });
// Call permission-sensitive operations directly from a user interaction.
await host.clipboard.writeText('Hello');
// On teardown: host.dispose().
```

The factory feature-tests browser APIs and never prompts for permission. Clipboard reads retain
the distinction between absent and empty text. Notifications request permission at `notify()`;
denials and delivery errors reject. `support` describes API availability, not permission grants.
Appearance follows `matchMedia`, with listeners removed on unsubscribe and disposal.

`fileDialogs(host).open()` uses File System Access when present and a standard file input
otherwise. Saving requires `showSaveFilePicker`; it resolves after the writable stream closes.
Browser selections expose names/bytes, so OS-path dialogs, desktop window controls and the OS
keyring report typed unsupported errors. Picker calls require a user interaction. A picker
`AbortError` returns `null` (the browser may also use it for a safety veto); read/write and other
permission errors reject. Browser APIs cannot apply native dialog titles, button labels or an
arbitrary starting directory.

For persistent notifications/actions, pass the app's own worker registration and install the
worker helper. Registration remains the app's responsibility:

```ts
// Page: after the app has registered its worker.
const registration = await navigator.serviceWorker.ready;
const host = createWebAppHost({
  appId: 'dev.example.notes',
  serviceWorker: { registration, messages: navigator.serviceWorker },
});
```

```ts
// App-owned service worker.
import { bindWebNotificationWorker } from '@kgx/app/web/worker';
const stop = bindWebNotificationWorker(self, 'dev.example.notes');
```

Without a worker, window notifications drop action buttons and close on host disposal. Worker
notifications persist; the helper forwards clicks only to existing controlled pages for this app.
Opening a closed app is not implemented here. See [web design and verification](../../../docs/architecture/web.md)
for permission boundaries and browser coverage. `pnpm --filter @kgx/app check:web` uses a fresh
Chromium session without preload/Node, task-owned files and origin-private storage; native OS
picker interaction and notification delivery remain separate manual checks.

### Mobile (Expo)

```ts
import { Appearance, Platform } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import * as Notifications from 'expo-notifications';
import { createMobileAppHost } from '@kgx/app/mobile';

const host = await createMobileAppHost({
  appId: 'dev.example.notes',
  appName: 'Notes',
  modules: {
    Platform,
    Appearance,
    Clipboard,
    SecureStore,
    FileSystem,
    DocumentPicker,
    Notifications,
  },
});
// On teardown: host.dispose().
```

Pass the app's installed modules; no wrappers are needed. The root entry imports none of them.
Missing modules report typed unsupported services. Creation probes SecureStore availability but
does not prompt for notification permission. SDK 58 interfaces are checked against the installed
modules in `verify/mobile.ts`.

The adapter preserves absent/empty clipboard text, scopes SecureStore keys and keychain service
to the app id, forwards appearance changes and removes subscriptions. OS-path dialogs and the
full desktop window-control service are unsupported. Portable import uses DocumentPicker and
reads a cache copy. Export asks for a directory, creates the supplied filename and awaits the
binary write. Existing names reject; providers may adjust a newly created filename. Native
dialog titles, extension filters, arbitrary starting paths and overwrite confirmation are not
available in this directory-export flow.

Notifications prepare an Android channel, request permission at `notify()` if permitted, and
scope tags, categories and responses to the app. Success means Expo accepted scheduling;
delivery still depends on permissions and the OS. The app owns its global foreground policy:

```ts
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});
```

Host disposal removes listeners and blocks queued operations; accepted notifications and their
categories persist. The app handles cold-start responses through its lifecycle integration.
See [mobile design and verification](../../../docs/architecture/mobile.md).
`pnpm --filter @kgx/app check:mobile` builds real SDK/adapter bundles for iOS and Android in
development and production modes. This proves bundling, not native execution; device checks
remain in K9.2c3b.

### Electron

The same port runs in main; the renderer uses a fixed preload bridge. Bundle the preload
as CommonJS with `electron` external (sandboxed preloads cannot load packages at run time).

```ts
// Main, after app.whenReady(), for one BrowserWindow.
import { ipcMain } from 'electron';
import { ElectronIpcRouter } from '@kgx/host-electron';
import { bindElectronAppHost, createElectronMainHost } from '@kgx/app/electron/main';

const router = new ElectronIpcRouter(ipcMain);
router.attach(window);
const host = await createElectronMainHost({
  window,
  appId: 'dev.example.notes',
  desktop: await import('@kgx/platform-desktop'), // OS keyring, with @napi-rs/keyring installed
});
const stop = bindElectronAppHost(router, host);
window.once('closed', () => {
  stop();
  host.dispose();
  router.dispose();
});
```

```ts
// Bundled preload. Window options: sandbox: true, contextIsolation: true, nodeIntegration: false.
import { contextBridge, ipcRenderer } from 'electron';
import { exposeElectronAppHost } from '@kgx/app/electron/preload';
exposeElectronAppHost(contextBridge, ipcRenderer); // window.kgxApp
```

```ts
// Renderer (window.kgxApp is an ElectronAppBridge).
import { createElectronAppHost } from '@kgx/app/electron';
const host = await createElectronAppHost(window.kgxApp);
await host.window.setTitle('Notes');
// On teardown: host.dispose() removes event listeners.
```

Use a distinct `electronAppChannels(prefix)` per window and pass it to both main and preload.
The router accepts only the attached window's main frame. The app must also guard navigation
to its trusted pages (`guardNavigation` from `@kgx/host-electron`). Main validates a fixed
operation list and every argument, rejects unknown fields, caps strings at 1 MiB, notification
actions at 32, and file filters/extensions at 64 each. The bridge exposes no raw IPC or Electron
event objects. Errors cross as data; `UnsupportedError` is restored in the renderer.

Window state uses content size and zero safe-area/keyboard insets. Clipboard uses Electron 44's
asynchronous text APIs and distinguishes an absent text format from an empty string. Notifications
replace tags and forward clicks/action ids; a failed delivery rejects `notify()`. `isSupported()`
reports OS capability, not permission or successful delivery. Appearance follows `nativeTheme`.
The keyring is injected explicitly; without it secure storage is unsupported, with a reason.

`pnpm --filter @kgx/app check:electron` builds and runs the shared suite in a real isolated
window, tests another window's sender rejection and saves a screenshot in the printed artifact
directory. It restores all clipboard formats, uses a memory secret store, and injects pickers
for task-owned temporary files to test real binary I/O over IPC. Native dialog panels and the OS
keyring require manual checks in K9.2e. On 2026-12-11 macOS passed seven of eight shared checks,
the extra binary round trip and sender isolation, but rejected notification delivery with
`UNErrorDomain error 1`; the command
correctly exits with failure. Notification delivery and Windows/Linux runs are NOT VERIFIED.

`@kgx/app/testing` has the conformance suite every adapter must pass:

```ts
for (const check of appHostConformance({ create })) it(check.name, () => check.run());
```

## Platform files

Put platform code beside a base file. A relative import picks the most specific file for the
target, the OS before the engine, as in React Native:

| Import     | macOS, native engine | macOS, Electron                                                     | Windows, legacy host                                                |
| ---------- | -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `./camera` | `camera.macos.ts`    | `camera.macos.electron.ts`, `camera.macos.ts`, `camera.electron.ts` | `camera.windows.legacy.ts`, `camera.windows.ts`, `camera.legacy.ts` |

Each list falls back to the base `camera.ts`. OS suffixes: `macos`, `windows`, `linux`, `ios`,
`android`, `web`. Engine suffixes: `electron`, `legacy`. The native engine has none, because its code
is the base file and Metro reserves `.native` for any mobile platform. A platform file that imports
its own base (`./camera` inside `camera.macos.ts`) gets the base.

- Bun: `kgxPlatformBunPlugin()` from `@kgx/app/bun` in `Bun.build` and, for `bun --hot`, in a
  `Bun.plugin()` preload. Pass `platformConditions(target)` as `conditions` too.
- Vite: `kgxPlatform()` from `@kgx/app/vite` (the browser by default).
- Metro: nothing to add; it already resolves `.ios`, `.android` and `.web`.
- `kgx check` typechecks the project once per target, as that target resolves imports, and fails when
  a platform file lacks something its base file exports.

Libraries can export per-platform entries under the conditions `kgx-<os>` and `kgx-<os>-<engine>`.

## At runtime

`platform.os`, `platform.engine`, `platform.version` (undefined when unknown) and
`platform.has(capability)`. Unknown capabilities are unsupported. Engine adapters call
`configurePlatform()` and `registerCapabilities()`; without them the platform is detected from the
runtime.
