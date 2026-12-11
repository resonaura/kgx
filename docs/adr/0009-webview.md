# ADR 0009 — WebView beside WebRenderer

Status: **proposed** (K7.7–K7.10).

## Context

The owner (2026-12-11) wants a `<WebView>` component beside `<WebRenderer>` (Phase 7), and asked
how to do it, given that system web views depend on the platform and legacy Windows has none of
the modern ones, while KGX already renders web-style content with its own components.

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

| Platform        | Default engine                         | Notes                                     |
| --------------- | -------------------------------------- | ----------------------------------------- |
| macOS, iOS      | WKWebView                              |                                           |
| Windows 10, 11  | WebView2 (Chromium)                    | the Evergreen runtime; installs on demand |
| Windows 7, 8.1  | WebView2 if present, else MSHTML       | WebView2 stopped at runtime 109 there     |
| Windows 95 – XP | MSHTML (the Internet Explorer control) | where Internet Explorer is installed      |
| Linux           | WebKitGTK                              | WPE WebKit for texture mode               |
| Android         | `android.webkit.WebView`               | through `react-native-webview` on mobile  |
| Electron engine | Chromium (`WebContentsView`)           | no system dependency                      |
| Web target      | `<iframe>`                             | sandboxed; sites may refuse framing       |

Optional engines, chosen in `kgx.json` by apps that need identical rendering everywhere: CEF
(Chromium Embedded Framework, about 100 MB, Windows 7 and later) and Servo (Rust, embeddable,
experimental). Neither is a default.

`webview.capabilities` lists what the running engine supports: JavaScript, a script bridge,
injected scripts, cookies and storage partitions, downloads, printing, find in page, zoom,
transparency, devtools, permission prompts, texture mode. A feature the engine lacks is reported
as unsupported, so the app decides what to show. When no engine exists (Windows 95 without
Internet Explorer), the component shows its fallback: a message and an "open in browser" action.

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
  has run there. MSHTML needs a Windows 95–XP test machine or VM.
- Child-view mode leaves the overlay limit in place until texture mode lands for that engine.
