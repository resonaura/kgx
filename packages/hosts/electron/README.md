# @kazumigx/host-electron

Electron as a **platform host** for KazumiGX, not a renderer: the page renders with the DOM host
(`DOM_HOST_ADAPTER`), and this package supplies the window, native materials and OS services
around it. Extracted from the Haus desktop shell.

| Entry                             | Process | Contents                                                        |
| --------------------------------- | ------- | --------------------------------------------------------------- |
| `@kazumigx/host-electron`         | main    | window chrome, IPC router, navigation guard, menus, file picker |
| `@kazumigx/host-electron/preload` | preload | `createHostBridge`, `exposeHostBridge`, `subscribeIpc`          |
| `@kazumigx/host-electron/shared`  | any     | types, channel names, payload validators, failure reports       |

```ts
// main
const chrome = new ElectronWindowChromeController({ title: 'Atelier' });
const window = new BrowserWindow(await chrome.prepareWindowOptions(preloadPath));
chrome.attach(window);
const router = new ElectronIpcRouter(ipcMain);
router.attach(window);
bindHostServices(router, window, chrome, { recovery });
guardNavigation(window, { devServerUrl: process.env.ELECTRON_RENDERER_URL });

// preload (bundled)
exposeHostBridge('kgx');
```

Security model: windows are sandboxed with context isolation and no Node integration; IPC
handlers answer only the attached window's `webContents`; every renderer payload is validated;
only `http(s)` links leave the app, through the system browser; failure reports carry a kind,
a standard error name and a hash, never messages or paths.

Window materials come from `@kazumigx/platform-materials` (macOS vibrancy, Windows acrylic,
Linux shell blur). `hostChannels('haus:el')` reproduces the Haus channel names.
