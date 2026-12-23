# Theme API

Every theme — built-in or third-party — is defined with the same public functions; there is no
privileged registry.

## Model

A theme is a stack of **layers** (`ThemeLayer`): tokens, geometry, palettes, material policies,
overlay policies, density, motion, component recipes, and selection defaults. Resolution order:

1. lineage (parents depth-first, each once; id collisions and cycles are errors),
2. the selected **family variant** (e.g. Classic `95 | 98 | 2000`, Luna `blue | olive | silver`),
3. app-scoped `overrides`,
4. accessibility layers (`reducedTransparency`, `highContrast`), always last.

Selection dimensions are independent: `variant`, `palette`, `appearance` (`light | dark | system`),
`material`, `overlay`, `density`, plus `reducedMotion` (zeroes durations, delays, repeats).
A **preset** (`defineThemePreset`) is a named selection, e.g. Aero Dark = Aero + `appearance: dark`.

## Merging rules

| Data                                | Rule                                                                |
| ----------------------------------- | ------------------------------------------------------------------- |
| tokens                              | groups merge deeply, leaves replace atomically                      |
| palettes, overlays, density, motion | replace per key                                                     |
| material policies                   | merge **per role**, so a variant can patch one role                 |
| component slots                     | per slot; `null` (`slot.disabled`) disables, absent inherits        |
| `variantSlots`                      | slot overrides for one component-variant option (Mizu plain/filled) |
| `replace: true`                     | drops inherited slots for that component                            |

## Slots

Slot bindings are `style`, `material`, `effect` (registry instance + params), `asset` (with
nine-slice/state images — themes must ship original assets only), or `component` (renderer-specific
replacement). `component(name).slot(name, selection)` returns `bound | disabled | absent` plus the
layer it came from, which `inspect()` exposes for devtools.

Style slots can also carry `typography.shadows` (CSS `text-shadow` order: the first entry paints
on top), `border.sides` (per-side width and colour over the base border) and `shadowPulse` (a
shadow list the element eases to and back from its own every `periodMs`; held still under reduced
motion). React Native renders the first text shadow only and no pulse.

## Built-in themes

| Theme   | Character                                                         | Variants / presets                             |
| ------- | ----------------------------------------------------------------- | ---------------------------------------------- |
| base    | neutral, square, borders + focus ring, all decoration disabled    | —                                              |
| mizu    | Mizu look: liquid glass, GlassRim, Kazumi/Mizu palettes           | palettes kazumi/graphite/warm/ocean            |
| classic | flat face, two-tone inset bevels; every colour is a token         | 95, 98, 2000; Standard + 21 schemes (react95)  |
| luna    | glossy gradients, rounded caption caps; Blue measured from XP.css | blue, olive, silver                            |
| aero    | backdrop-blurred frames, 7.css controls, focus glow               | vista, seven; Aero Dark preset                 |
| metro   | flat, square, accent tiles, no depth (not Fluent)                 | five accent palettes                           |
| shadcn  | zinc neutrals, hairline borders, soft ring                        | zinc/slate/stone                               |
| heroui  | rounded, solid/flat/bordered/light/shadow buttons, press scale    | primary/secondary/success; `blurred` materials |

Retro themes are data approximations; they ship no Microsoft bitmaps, icons, sounds or fonts.

## Using a theme with the kit

`KgxUiProvider` takes `design` (a theme or preset) and an optional `designSelection` (variant,
palette, material, overlay, density). Appearance follows `mode` (`auto` without a document
`data-theme` uses the theme's default); `reducedTransparency`, `reducedMotion`, and
`highContrast` come from the viewport. Without `design` the kit renders its built-in Mizu skin
(`test/fixtures/kit.json`).

The provider's optional `windowTint` affects the background, surface and glass tokens across
the tree. Omit it or pass `false` for the original palette. Pass `true` to follow the accent,
or a `ColorValue` such as `colorToken('hueBlue')` for a separate source. The host can supply
a sampled colour. The kit never reads the wallpaper. High contrast bypasses tinting.
The accent, file tags and foreground tokens retain their original colours.

Studio uses `mizuAccentSelection(mizu, 'Red', true)` with the chosen accent and Mizu's
system hues. Use `resolveWindowColors(theme)` for desktop content, alternate rows, separators,
sidebar icons and selection. The same roles work in light and dark appearances.

Contracted components and the slots they draw:

| Component  | Slots drawn                                                      | Intents                                |
| ---------- | ---------------------------------------------------------------- | -------------------------------------- |
| `Button`   | root, surface (recipe), leading, label, decoration               | variant plain/glass/filled, tone, size |
| `Card`     | surface, decoration                                              | variant plain/glass                    |
| `Input`    | field, decoration                                                | size                                   |
| `Checkbox` | box, indicator (glyph color), label                              | state unchecked/checked/indeterminate  |
| `Switch`   | track, thumb, decoration (rim and drag lens)                     | state off/on                           |
| `Modal`    | backdrop (else overlay-policy scrim), surface, title, decoration | —                                      |

The rest of the kit uses the generic `useSkin(contract, intents)` hook (`src/design/skin.tsx`):

| Contract    | Components                                | Slots                                          | Intents                    |
| ----------- | ----------------------------------------- | ---------------------------------------------- | -------------------------- |
| `dialog`    | `AlertDialog` (`kind: alert`)             | backdrop, surface, title, decoration           | kind modal/alert           |
| `input`     | `Input`, `Combobox` field                 | `placeholder` (text colour; DOM, RN only)      | size                       |
| `slider`    | `Slider`                                  | rail, fill, thumb, decoration (rim + lens)     | —                          |
| `progress`  | `Progress`                                | track, fill                                    | —                          |
| `select`    | `Select` field                            | field, decoration                              | —                          |
| `popover`   | `Select`/`Combobox` menus, `Popover`      | surface, option, decoration                    | state idle/active/selected |
| `segmented` | `SegmentedControl`                        | track, indicator, segment, decoration          | —                          |
| `tabs`      | `TabBar`                                  | track, indicator, segment, decoration          | —                          |
| `menu`      | `ActionMenu`, `ContextMenu`               | surface, item, separator, decoration           | tone, state idle/active    |
| `sheet`     | `Sheet`                                   | backdrop, surface, handle, decoration          | —                          |
| `stepper`   | `Stepper`                                 | field, button, separator, decoration           | —                          |
| `toolbar`   | `ToolbarGroup`, `Toolbar` groups          | group, decoration                              | —                          |
| `sidebar`   | `Sidebar`, `SidebarMenuButton`, separator | surface, item, separator, backdrop, decoration | state idle/active          |

The `window` contract has no kit component; desktop hosts draw it. A plain button inside a group
draws no decoration of its own (the group does). Without `design` every `useSkin` call returns the
kit's own style object, so the legacy output cannot drift (165-entry fixture).

The provider's `liquidGlass` settings are part of the resolution (`ThemeSelection.liquidGlass`) and
reach material factories as `MaterialContext.liquidGlass`; Mizu's `control` glass uses them.

Per slot: **bound** replaces the kit's look (or patches the theme's recipe), **disabled** leaves
structure only (decoration: nothing), **absent** keeps the kit's look drawn with the theme's
palette. Missing fills come from the material policy (`control` for the `glass` button intent,
`card`/`cardPlain`, `field`, `overlay`). Contract **intents** are the kit's vocabulary; a theme maps
them onto its own recipe options with `intents` (shadcn: `plain → ghost`, `tone.critical →
destructive`), and unmapped intents pass through by name. The kit draws the glass-rim effect; for
other effects it uses the binding's `style`, and `asset`/`component` bindings keep the kit default
(`slotSkin` reports them as `unsupported`).
