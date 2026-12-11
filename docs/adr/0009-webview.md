# ADR 0009 — WebView beside WebRenderer

Status: **proposed** (K7.7–K7.10).

## Context

The owner (2026-12-11) wants a `<WebView>` component beside `<WebRenderer>` (Phase 7), and asked
how to do it, given that system web views depend on the platform and legacy Windows has none of
the modern ones, while KGX already renders web-style content with its own components.
The same day the owner added: Windows 3.11 may become a target, though unlikely; the web
component Windows 95 has (MSHTML) cannot render the current web; and Supermium, a Chromium fork
for old Windows, could serve systems older than Windows 10, though it starts at Windows XP.

They solve two different problems:

- **WebRenderer** renders the app's own HTML, CSS and React as KGX primitives. It is themeable,
  runs on every KGX target (Windows 95 and WASM included), and is not a browser: a page's own
  scripts, the DOM APIs and the web platform are out of its scope.
- **WebView** shows content the app does not control: OAuth and payment pages, documentation,
  third-party dashboards (a Home Assistant panel), any URL. That needs a real browser engine: the
  full HTML, CSS and JavaScript platform, process isolation, TLS, cookies, media. KGX cannot write
  one (the scale of Ladybird or Servo), and WebRenderer cannot stand in for one.

## Decision

### One component, an engine per platform, capabilities reported

`<WebView>` is one API in `@kgx/ui`. Each platform supplies an engine, and the component reports
what that engine can do instead of stripping the API to the weakest platform:

| Platform                 | Engines, in default order           | Notes                                     |
| ------------------------ | ----------------------------------- | ----------------------------------------- |
| macOS, iOS               | WKWebView                           |                                           |
| Windows 10, 11           | WebView2 (Chromium)                 | the Evergreen runtime; installs on demand |
| Windows 7 – 8.1          | WebView2, Supermium, remote, MSHTML | WebView2 is frozen at runtime 109 there   |
| Windows XP, Vista        | Supermium, remote, MSHTML           |                                           |
| Windows 95, 98, ME, 2000 | remote, MSHTML                      | MSHTML only renders the old web           |
| Windows 3.11             | remote                              | not a KGX target today; see below         |
| Linux                    | WebKitGTK                           | WPE WebKit for texture mode               |
| Android                  | `android.webkit.WebView`            | through `react-native-webview` on mobile  |
| Electron engine          | Chromium (`WebContentsView`)        | no system dependency                      |
| Web target               | `<iframe>`                          | sandboxed; sites may refuse framing       |

An app may reorder the engines in `kgx.json`, for example to put Supermium's current Chromium
ahead of WebView2 109 on Windows 7.

Optional engines, chosen in `kgx.json` by apps that need identical rendering everywhere: CEF
(Chromium Embedded Framework, about 100 MB, Windows 7 and later) and Servo (Rust, embeddable,
experimental). Neither is a default.

`webview.capabilities` lists what the running engine supports: JavaScript, a script bridge,
injected scripts, cookies and storage partitions, downloads, printing, find in page, zoom,
transparency, devtools, permission prompts, texture mode. A feature the engine lacks is reported
as unsupported, so the app decides what to show. When no engine is reachable (an offline Windows
95 machine without Internet Explorer), the component shows its fallback: a message, and an "open
in browser" action where a browser exists.

### Legacy Windows: Chromium over the DevTools protocol, local or remote

MSHTML exists on Windows 95 to XP wherever Internet Explorer is installed, but it renders the web
of its time: most current sites fail in it. Two engines give old systems the current web, and one
backend drives both: **the CDP engine**, which controls a Chromium over the Chrome DevTools
Protocol. Frames arrive through `Page.startScreencast` into a KGX texture, input goes out through
`Input.dispatch*`, and navigation, scripts and the bridge go through `Page` and `Runtime`.

- **Supermium, local (Windows XP to 8.1).** A current Chromium fork for Windows XP, 2003, Vista,
  7 and 8.x (`win32ss/supermium`, v150 on 2026-12-01). It ships as a browser, not as an
  embeddable library, so it runs as a separate process under CDP. As of 2026-12-11 its repository
  states no licence, so KGX neither bundles nor redistributes it: an app uses a Supermium the user
  installed, until its author grants terms. Asking the author is the owner's decision. Still to
  verify: that Supermium runs headless and serves CDP on XP.
- **Remote engine (any system with TCP/IP, down to Windows 95 and 3.11).** A web host
  (`kgx-webhost`, a sidecar from ADR 0007) runs a headless Chromium on a modern machine the user
  owns: their PC, their server, a Haus Hub. The legacy client shows its frames and sends input
  over `@kgx/ipc` remote mode. Frames are delta rectangles, reduced to the client's colour depth
  with the palette and dithering code KGX already has for legacy icons (`@kgx/identity`).
  Prior art: WRP (Web Rendering Proxy) and Browservice serve current pages to retro machines from
  a headless Chromium. The link runs over KGX's secure channel (ADR 0007 §6: Noise, X25519,
  ChaCha20-Poly1305, Monocypher in the legacy build), which needs no TLS from the old system, and
  pairs the way a Hub does. The web host sees everything the user browses, so it runs only on a
  machine the user trusts, and never on the open internet without authentication.
- **MSHTML** stays as the offline last resort, and as an explicit choice for intranet pages built
  for Internet Explorer.

Windows 3.11 is not a KGX target: the legacy host is Win32, and Windows 3.11 would need Win32s or
a Win16 host, a project of its own. If it ever becomes one, its WebView is the remote engine only.

### API

`src` or `html`; navigation policy (allowlist, and a callback that may cancel); `onLoad`,
`onNavigate`, `onTitle`, `onError`; history (back, forward, reload, stop); a typed message bridge
(`postMessage` both ways, declared like an `@kgx/ipc` contract and validated); injected scripts;
user agent; a storage partition per view; permissions mapped to `kgx.json` capabilities (ADR
0008); devtools only in development.

Security: page content never reaches Node, Bun or host modules except through declared bridge
messages; navigation outside the allowlist is denied by default; each app gets its own storage
partition.

### How it composites with KGX

1. **Native child view, first.** The engine's view (NSView, HWND or a WebView2 visual, GtkWidget)
   sits in the window at the rectangle KGX lays out, and moves, clips and hides with it. The
   limit is the one Electron and Tauri share: KGX popups cannot draw over the web view. KGX
   reports the conflict in development and can lift an overlay into a separate native layer.
2. **Texture mode, later, where the engine allows it.** Frames go into a KGX texture, so the view
   clips, rounds, transforms, blurs and layers like any element: WebView2's composition
   controller, CEF off-screen rendering, WPE WebKit. WKWebView and MSHTML stay in child-view mode.

### WebRenderer as a fallback

For `html` the app wrote itself (trusted), `<WebView mode="auto">` may render through WebRenderer
when no engine exists. Arbitrary URLs never fall back to WebRenderer.

## Consequences

- Each OS needs its own adapter, tested on that OS; every adapter stays NOT VERIFIED until it
  has run there. MSHTML, Supermium and the remote client need Windows 95–8.1 test machines or VMs.
- Screencast frames suit logins, documents and dashboards, not video or games; the frame rate and
  latency of the CDP engine are measured, not promised.
- Child-view mode leaves the overlay limit in place until texture mode lands for that engine.
