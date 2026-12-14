<!-- SPDX-License-Identifier: Apache-2.0. -->

# KGX charts

`@kgx/charts` compiles data into the existing renderer-neutral scenes. `KgxChart` uses the
selected KGX palette and the same Canvas/SVG painters for ordinary and composed charts.

## Nested proportional series

Pass `circular.rings` to compose independent proportional series. Every ring keeps its own
total, values, tooltip data and stable identity. The existing `circular.items` form continues
to describe one pie/donut, including its center label/value.

```tsx
import { KgxChart, type ChartCircularRingsData } from '@kgx/charts';

const revenue: ChartCircularRingsData = {
  unit: '$',
  rings: [
    {
      id: 'previous',
      label: 'Last year',
      items: [
        { id: 'q1', label: 'Q1', value: 3200 },
        { id: 'q2', label: 'Q2', value: 6800 },
      ],
    },
    {
      id: 'current',
      label: 'This year',
      items: [
        { id: 'q1', label: 'Q1', value: 4800 },
        { id: 'q2', label: 'Q2', value: 5200 },
      ],
    },
  ],
};

export function RevenueChart() {
  return (
    <KgxChart
      kind="donut"
      circular={revenue}
      width={360}
      height={280}
      onHoverChange={(tooltip) => console.log(tooltip?.key, tooltip?.rows)}
    />
  );
}
```

Use this within the application's existing `KgxUiProvider` and renderer host. Defaults place
rings from inside to outside with a gap and shared empty center. Theme changes preserve the
data and geometry. Reuse existing cards, text and layout components for titles, summaries or
custom legends instead of introducing another chart stack.

`innerRadiusRatio` and `outerRadiusRatio` can set each ring's geometry relative to the full
chart radius; valid values satisfy `0 <= inner < outer <= 1`. Each ring may override `unit`,
`padAngleDeg`, `showSliceLabels` and individual slice colors. Ring IDs are nonempty unique
strings; slice IDs are nonempty and unique within each ring. Reusing `q1` across rings is
supported. Legend IDs encode both identities; hiding a legend entry affects only that ring's
slice. Hover indices refer to the current visible scene; use the tooltip key for identity.
The center and gaps do not select an adjacent ring. Invalid IDs/geometry produce an error.
Choose either `items` or `rings`, rather than mixing the two data forms.

The values above yield 32% and 48% for Q1 independently. They share the same established
proportional-series compiler; single-series geometry, identifiers and center content keep
their previous behavior. Canvas and SVG consume the same composed scene.

## Runnable native example and verification

After the initial workspace build, run from the repository root:

```sh
pnpm --filter @kgx/runtime check:charts
```

The example is [runtime/verify/charts.ts](../../hosts/runtime/verify/charts.ts). It sends the
actual `KgxChart` tree through framed MessagePack into the built VM bundle, mounts a real
native headless GPU surface, checks exact ring pixels in light/dark modes, moves the native
pointer across rings and checks independent tooltip values. It also checks recovery after
invalid wire data and releases the GPU owner. Failure PNGs remain at the reported temporary
path. This is a headless example; live-window hosting remains a separate runtime task.

The scene tests additionally cover three palette/appearance selections, hidden slices,
empty series, colliding textual IDs, active hit indices and full-resolution Skia Canvas/SVG
readback at 1x/2x. macOS GPU evidence does not verify other OSes or a physical React Native
device. These checks cover nested composition, not every behavior of every chart API.
