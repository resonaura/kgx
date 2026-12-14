<!-- SPDX-License-Identifier: Apache-2.0. -->

# TypeScript & React Guide (`@kgx/ui`, `@kgx/charts`)

## Prerequisites

- Node.js `>= 24.11.0`
- `pnpm@11.22.0`

```bash
pnpm install
pnpm --filter @kgx/ui build
pnpm --filter @kgx/charts build
```

## Component Composition, State & Events

`@kgx/ui` exports a unified component surface supporting compound form/overlay parts (`ButtonGroup`,
`Form`, `Select`, `DataGrid`, `NavigationStack`, `Section`, `LabeledContent`, `Picker`, `Toggle`)
while `@kgx/charts` renders interactive charts and `Chart` / `*Mark` compositions through the
same `<canvas>` and native Skia surface.

## Themes & Icon Providers

Wrap your application tree in `<KgxUiProvider design={...} mode="dark" | "light" iconPack={...}>`:

- Built-in theme families: `mizu`, `aero`, `base`, `classic`, `luna`, `metro`.
- Built-in pluggable icon packs (`23+`): `'lucide'`, `'material-symbols'`, `'fluent'`, `'heroicons'`,
  `'tabler'`, `'phosphor'`, `'untitledui'`, `'atlas'`, `'feather'`, `'radix'`, `'remix'`, `'ionicons'`,
  `'iconoir'`, `'mingcute'`, `'solar'`, `'mynaui'`, `'majesticons'`, `'unicons'`, `'css-gg'`,
  `'flowbite'`, `'eva'`, `'humbleicons'`, or custom providers via `createIconifyProvider` /
  `extendIconProvider`.

## Runnable Example & Studio

Run the interactive TypeScript composition showcase (DOM / Happy-DOM):

```bash
pnpm vitest run packages/components/charts/test/showcase-app.test.tsx
```

Launch the interactive component studio (`1 component per page`):

```bash
pnpm --filter @kgx/studio dev
```

See [showcase-app.test.tsx](../../packages/components/charts/test/showcase-app.test.tsx).
