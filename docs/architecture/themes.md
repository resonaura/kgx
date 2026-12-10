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

## Built-in themes

| Theme   | Character                                                        | Variants / presets                             |
| ------- | ---------------------------------------------------------------- | ---------------------------------------------- |
| base    | neutral, square, borders + focus ring, all decoration disabled   | —                                              |
| mizu    | Haus look: liquid glass, GlassRim, Haus palettes (byte-compared) | palettes haus/graphite/warm/ocean              |
| classic | flat face, two-tone inset bevels                                 | 95, 98, 2000                                   |
| luna    | glossy gradients, rounded caption caps                           | blue, olive, silver                            |
| aero    | backdrop-blurred frames, glossy controls, hover glow             | vista, seven; Aero Dark preset                 |
| metro   | flat, square, accent tiles, no depth (not Fluent)                | five accent palettes                           |
| shadcn  | zinc neutrals, hairline borders, soft ring                       | zinc/slate/stone                               |
| heroui  | rounded, solid/flat/bordered/light/shadow buttons, press scale   | primary/secondary/success; `blurred` materials |

Retro themes are data approximations; they ship no Microsoft bitmaps, icons, sounds or fonts.
