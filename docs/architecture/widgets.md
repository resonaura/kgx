<!-- SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. -->

# YuzuOS Widget System & Developer API

YuzuOS provides a Desktop & Notification Center Widget System across two synchronized host surfaces — the **Desktop Surface Layer** and the **Notification Center Drawer** — backed by a renderer-neutral SDK (`@kgx/desktop/widgets`) that works across both DOM and KazumiGX WASM / native renderers.

## Surfaces & Geometry

### Widget Families

| Family       | Grid Cells | Widget Units | Base Size (`px`) | Surfaces                                          |
| ------------ | ---------- | ------------ | ---------------- | ------------------------------------------------- |
| `small`      | 2×2        | 1×1          | `170 × 170`      | Desktop, Notification Center (side-by-side pairs) |
| `medium`     | 4×2        | 2×1          | `356 × 170`      | Desktop, Notification Center                      |
| `large`      | 4×4        | 2×2          | `356 × 356`      | Desktop, Notification Center                      |
| `extraLarge` | 8×4        | 4×2          | `728 × 356`      | Desktop only                                      |

- Corner geometry: continuous superellipse squircle (`24px` radius, `smoothing: 1.6`).
- Standard padding: `14px` (`0px` full-bleed when `manifest.edgeToEdge === true`).
- Grid gap: `16px` (`WIDGET_GRID_STEP = 186px`).

### Desktop Surface Layer (`zIndex: 1`)

- Renders strictly above the wallpaper (`Ground`, `zIndex: 0`) and beneath application windows (`zIndex >= 2`).
- Uses `pointerEvents: 'none'` on the layer root and `pointerEvents: 'auto'` on placed widget cards so clicks and right-clicks on empty desktop areas continue reaching `Ground` (including **Edit Widgets…**).
- Magnetic grid placement (`resolveMagneticDrop`) snaps dragged widgets to the nearest grid slot, displays a translucent white rounded outline guide (`WidgetSnapOutline`), and smoothly relocates colliding neighbors without overlap.
- Layouts, sizes, instance IDs, and per-instance configs persist per screen (`screenId`, `col`, `row`) via `StorePort`.

### Notification Center Drawer

- Displays placed widgets in a vertical scrollable stack pairing consecutive `small` widgets side-by-side (`packNotificationCenterRows`) and rendering `medium` / `large` full-width.
- Supports vertical drag-to-reorder, horizontal drag-out onto the Desktop, right-click configuration / resize / remove, and a bottom **Edit Widgets** button.

## Visual Modes & Wallpaper Tinting

Controlled via **Settings → Desktop & Dock → Widgets**:

- **Show Widgets on Desktop** (`wishes.widgets.showOnDesktop`)
- **Show Widgets in Stage Manager / Windowed Mode** (`wishes.widgets.showInWindowedMode`)
- **Dim widgets on desktop** (`wishes.widgets.style`):
  - `automatic` (_default_): renders in full color when the desktop is focused (`bare` or no focused window) and transitions smoothly into desaturated, wallpaper-tinted monochrome glass when any application window is focused.
  - `monochrome`: always renders in wallpaper-tinted monochrome glass.
  - `fullColor`: always renders in full color.

Individual widgets may set `manifest.prefersFullColor: true` to prefer full color in `automatic` mode while still obeying an explicit `monochrome` system override. Monochrome tinting is implemented using renderer-neutral `@kgx/ir` translucent `SolidMaterial` washes and context-aware widget palettes (`ctx.renderingMode`, `ctx.tintColor`), ensuring identical visual fidelity across DOM and KazumiGX WASM/native.

## TypeScript SDK (`@kgx/desktop/widgets`)

```ts
import type {
  WidgetManifest,
  WidgetProvider,
  WidgetRenderContext,
  WidgetConfigurationSchema,
  ActionIntentRequest,
  ActionIntentResult,
  WidgetCenter,
} from '@kgx/desktop/widgets';
```

### Core Contracts

- **`WidgetManifest`**: declares `id`, `appId`, `appName`, `displayName`, `description`, `supportedFamilies`, optional `entry`, `prefersFullColor`, `edgeToEdge`, `refreshPolicy`, `configurationSchema`, and `intents`.
- **`WidgetConfigurationSchema`**: declarative field array supporting `string`, `boolean`, `number`, `select`, and `dynamicOptions` (`queryKey` resolved asynchronously via `provider.loadOptions(queryKey)`). Each widget instance stores an independent `WidgetConfig`.
- **`WidgetProvider<TData>`**:
  - `placeholder(family, config): TData` — synchronous preview/fallback data.
  - `getTimeline({ family, config, now }): Promise<WidgetTimeline<TData>> | WidgetTimeline<TData>` — returns scheduled timestamped entries plus reload policy (`atEnd` | `after` | `never`).
  - `render(data, ctx: WidgetRenderContext): ReactNode` — renders the widget view.
  - Optional `subscribe(onInvalidate)`, `performIntent(request)`, and `loadOptions(queryKey)`.
- **Interactivity Primitives**:
  - `<WidgetLink ctx appId target?>`: deep-links into the host app (`small` wraps the card; larger families support multiple distinct tap targets).
  - `<WidgetButton ctx intentId payload?>` and `<WidgetToggle ctx intentId checked payload?>`: invoke `performIntent` in the background **without launching or focusing the app window**, then immediately reload timelines.
- **Fault Isolation & Throttling**:
  - Every widget card renders inside `WidgetErrorBoundary`; throwing widgets show a graceful `"Widget unavailable"` placeholder without affecting the shell.
  - `WidgetManager.setThrottled(reason, active)` pauses scheduled background timers while the session is locked, in low-power mode, covered by a fullscreen space, or hidden, then refreshes immediately on resume.

## External `.app` Discovery & IPC

On Linux YuzuOS hosts (`@kgx/yuzu-registry/node`), `discoverWidgetBundles` and `watchWidgetFolders` scan and hot-watch:

- Built-in bundles and `/Applications/*.app/Contents/Widgets/widgets.json`
- `~/.local/share/yuzu/widgets/<pack>/widgets.json` (and `$XDG_DATA_DIRS/yuzu/widgets/`)

All `entry` and manifest paths are canonicalized with `realpath` and verified to stay inside their bundle root (rejecting symlink escapes).

External apps communicate with the shell (`yuzuos.shell`) over `YuzuHost.ipc` using `createAppWidgetBridge` and `WIDGET_IPC_TOPICS`:

| Topic                         | Direction   | Purpose                                                   |
| ----------------------------- | ----------- | --------------------------------------------------------- |
| `yuzu.widget.timeline.reload` | App → Shell | Trigger `WidgetCenter.reloadTimelines(widgetId?)`         |
| `yuzu.widget.snapshot.push`   | App → Shell | Push fresh serializable snapshot data to active instances |
| `yuzu.widget.intent.run`      | Shell → App | Execute an Action Intent in the background                |
| `yuzu.widget.intent.result`   | App → Shell | Correlated Action Intent completion result                |
| `yuzu.widget.options.query`   | Shell → App | Query `dynamicOptions` for the configuration popover      |
| `yuzu.widget.options.result`  | App → Shell | Correlated dynamic option list response                   |

## Reference Built-in Widgets

1. **World Clock** (`com.kazumigx.yuzuos.clock.world`): `small`, `medium`; 12 modern full-squircle & circular dials (`Classic (Day/Night)`, `Lunar Horizon` with live 3D lunar phase aperture, `Observatory Moon` hero lunar cosmos, `Typograph Squircle`, `Atelier Roman`, `California Cushion`, `Sunray Emerald`, `Solaris Horizon`, `Chrono Instrument`, `Monolith Titanium`, `Station Railway`, `Meridian Concentric`), faceted vector hands with smooth real-time sweeping seconds, configurable timezone & digital readout, multiple independent instances.
2. **Notes & Tasks** (`com.kazumigx.yuzuos.notes.checklist`): `small`, `medium`, `large`; `dynamicOptions` folder picker, background interactive task checkboxes (`toggle-task` intent), and per-note deep links.
3. **Weather** (`com.kazumigx.yuzuos.weather.forecast`): `small`, `medium`, `large`; `dynamicOptions` saved-city picker, dynamic sky gradients, hourly & multi-day forecast.
4. **Calendar** (`com.kazumigx.yuzuos.calendar.upcoming`): `small`, `medium`; `dynamicOptions` calendar filter, upcoming schedule, and direct per-event deep links.
