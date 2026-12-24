# @kgx/icons

Takes the icon of an application and draws it as a tile with the corners, the light and the rim of
the desktop, in four looks: default (light or dark), dark, clear and tinted. It has no user
interface and does not depend on one.

```ts
import { createAppIcons } from '@kgx/icons/node';
import { decodeWithCanvas } from '@kgx/icons/canvas'; // SVG, WebP, JPEG; optional

const icons = createAppIcons({ cacheRoot: '/home/me/.cache/kgx/icons', decode: decodeWithCanvas });

const all = await icons.variants('/usr/share/icons/hicolor/scalable/apps/foot.svg', '#bf5af2');
all?.light.png; // also dark, clearLight, clearDark, tintedLight, tintedDark

const one = await icons.icon(path, { style: { appearance: 'clear' }, dark: true });
await icons.prepare(everyOtherPath); // in the background, after the calls that wait
await icons.dispose();
```

- `@kgx/icons` is the pure engine: pixels in, pixels out. It runs in a browser too.
- `@kgx/icons/node` adds PNG, the cache and the workers. The C++ worker
  (`pnpm --filter @kgx/icons build:worker`, or `KGX_ICON_WORKER=<path>`) draws several icons at once.
  Without it the TypeScript engine draws on a thread of its own.
- The cache keeps four layers for each image; every tint and every clear look is made from them. Its
  folder is named after the engine that drew it, so a new engine draws anew.

**The two engines are not the same picture.** The C++ worker finds the foreground of some icons
that the TypeScript engine leaves whole (`opaque-square` in the fixtures). Both do exactly what they
do in Haus: `test/haus.test.ts` compares them with planes taken there
(`node test/fixtures/take.ts <haus>/packages/icons/dist`).
