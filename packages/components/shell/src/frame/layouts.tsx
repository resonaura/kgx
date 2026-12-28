/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { ARRANGEMENTS, zoneRect, type Arrangement, type FillZone } from '@kgx/spaces';
import { Box, Glass, Pressable, Row, Stack, Text } from '@kgx/ui';

/** What the menu of the zoom button offers; the names are those of the commands of `@kgx/spaces`. */
export type Layout =
  FillZone | Arrangement | 'center' | 'back' | 'full-screen' | 'split-left' | 'split-right';

export interface LayoutMenuProps {
  /** Layouts that the window cannot have now. */
  readonly disabled?: readonly string[];
  /** The keys for a layout, as they show in its hint. */
  readonly shortcuts?: Readonly<Record<string, string | undefined>>;
  /** The words of the menu in the language of the person. English without it. */
  readonly localize?: (name: string) => string;
  readonly onChoose: (layout: Layout) => void;
}

const asIs = (name: string): string => name;

const NAMES: Readonly<Record<Layout, string>> = {
  fill: 'Fill',
  center: 'Center',
  left: 'Left',
  right: 'Right',
  top: 'Top',
  bottom: 'Bottom',
  'top-left': 'Top Left',
  'top-right': 'Top Right',
  'bottom-left': 'Bottom Left',
  'bottom-right': 'Bottom Right',
  'left-right': 'Left & Right',
  'right-left': 'Right & Left',
  'top-bottom': 'Top & Bottom',
  'bottom-top': 'Bottom & Top',
  quarters: 'Quarters',
  'left-quarters': 'Left & Quarters',
  'right-quarters': 'Right & Quarters',
  'top-quarters': 'Top & Quarters',
  'bottom-quarters': 'Bottom & Quarters',
  back: 'Return to Previous Size',
  'full-screen': 'Entire Screen',
  'split-left': 'Split View, Left',
  'split-right': 'Split View, Right',
};

const SECTIONS: readonly (readonly [string, readonly Layout[]])[] = [
  [
    'Move & Resize',
    [
      'left',
      'right',
      'top',
      'bottom',
      'top-left',
      'top-right',
      'bottom-left',
      'bottom-right',
      'fill',
      'center',
    ],
  ],
  [
    'Fill & Arrange',
    [
      'left-right',
      'right-left',
      'top-bottom',
      'bottom-top',
      'quarters',
      'left-quarters',
      'right-quarters',
      'top-quarters',
      'bottom-quarters',
    ],
  ],
  ['Full Screen', ['full-screen', 'split-left', 'split-right']],
];

const PICTURE = { x: 0, y: 0, width: 30, height: 20 } as const;
const isArranged = (layout: Layout): layout is Arrangement => Object.hasOwn(ARRANGEMENTS, layout);

/** The parts of the small screen that the window takes, the window itself first. */
function partsOf(layout: Layout) {
  if (layout === 'center') return [{ x: 7, y: 5, width: 16, height: 10 }];
  if (layout === 'full-screen') return [PICTURE];
  if (layout === 'split-left' || layout === 'split-right') {
    const sides =
      layout === 'split-left' ? (['left', 'right'] as const) : (['right', 'left'] as const);
    return sides.map((side) => {
      const half = zoneRect(side, PICTURE);
      return { ...half, width: half.width - 0.75, x: side === 'left' ? 0 : half.x + 0.75 };
    });
  }
  if (layout === 'back') return [];
  const zones: readonly FillZone[] = isArranged(layout) ? ARRANGEMENTS[layout] : [layout];
  return zones.map((zone) => zoneRect(zone, { ...PICTURE }, 2));
}

function Picture({ layout }: { readonly layout: Layout }) {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          position: 'relative',
          width: px(PICTURE.width),
          height: px(PICTURE.height),
          overflow: 'hidden',
        },
        corners: corners(4.5, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.14)),
      }}
    >
      {partsOf(layout).map((part, index) => (
        <Box
          key={`${part.x}-${part.y}`}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(part.x), top: px(part.y) },
              width: px(part.width),
              height: px(part.height),
            },
            corners: corners(layout.startsWith('full') || layout.startsWith('split') ? 0 : 2.5),
            material: new SolidMaterial(colorToken('textPrimary', index === 0 ? 0.85 : 0.42)),
          }}
        />
      ))}
    </Box>
  );
}

/** The layouts for a window, by picture: a part of the screen, several windows, full screen. */
export function LayoutMenu({
  disabled = [],
  shortcuts = {},
  localize = asIs,
  onChoose,
}: LayoutMenuProps): React.ReactElement {
  const button = (layout: Layout, children: React.ReactNode, padding: number) => {
    const keys = shortcuts[layout];
    const name = localize(NAMES[layout]);
    return (
      <Pressable
        key={layout}
        ariaLabel={name}
        ariaKeyShortcuts={keys}
        title={keys === undefined ? name : `${name}  ${keys}`}
        disabled={disabled.includes(layout)}
        onActivate={() => onChoose(layout)}
        style={{
          layout: { padding: insets(padding), flexShrink: 0 },
          corners: corners(8, 'round'),
          material: new SolidMaterial(transparentColor),
          cursor: 'default',
          opacity: disabled.includes(layout) ? 0.35 : 1,
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.14)) } },
        }}
      >
        {children}
      </Pressable>
    );
  };
  return (
    <Glass
      // The menu lies over the words of its window, which must not be read through it.
      variant="menu"
      role="dialog"
      ariaLabel={localize('Window Layouts')}
      paddingPx={0}
      radiusPx={18}
      style={{
        layout: { width: px(232), padding: insets(12), gap: px(10) },
        shadows: [{ offsetX: 0, offsetY: 12, blurRadius: 40, color: colorToken('shadow') }],
      }}
    >
      {SECTIONS.map(([title, layouts]) => (
        <Stack key={title} role="group" ariaLabel={localize(title)} gapPx={4}>
          <Text tone="secondary" size={11} weight={600}>
            {localize(title)}
          </Text>
          <Row gapPx={0} wrap>
            {layouts.map((layout) => button(layout, <Picture layout={layout} />, 5))}
          </Row>
        </Stack>
      ))}
      {button(
        'back',
        <Text tone="primary" size={13}>
          {localize(NAMES.back)}
        </Text>,
        5,
      )}
    </Glass>
  );
}
