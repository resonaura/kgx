/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { hue, type IconHue } from '@kgx/icons';
import {
  colorToken,
  corners,
  insets,
  parseColorInput,
  px,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { ActionMenu, Box, KgxIcon, Pressable, Row, type MenuEntry } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';

/** Inks in the colours of the system. */
const INKS: readonly (readonly [string, IconHue])[] = [
  ['Red', 'red'],
  ['Orange', 'orange'],
  ['Yellow', 'yellow'],
  ['Green', 'green'],
  ['Mint', 'mint'],
  ['Cyan', 'cyan'],
  ['Blue', 'blue'],
  ['Indigo', 'indigo'],
  ['Purple', 'purple'],
  ['Pink', 'pink'],
  ['Graphite', 'graphite'],
  ['Black', 'ink'],
  ['White', 'paper'],
];

export function Drop({
  color,
  size,
  chosen,
}: {
  /** Null is no colour at all. */
  readonly color: string | null;
  readonly size: number;
  readonly chosen?: boolean;
}): React.ReactElement {
  return (
    <Box
      ariaHidden
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(size),
          height: px(size),
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(parseColorInput(color ?? undefined, transparentColor)),
        border: {
          width: chosen ? 2 : 1,
          style: 'solid',
          color: chosen ? colorToken('accent') : colorToken('textPrimary', 0.28),
        },
      }}
    >
      {color === null && <KgxIcon name="close" size={size * 0.62} color={colorToken('critical')} />}
    </Box>
  );
}

/** A button with a colour in it, and the inks to choose from. */
export function InkButton({
  label,
  value,
  none,
  onChange,
}: {
  readonly label: string;
  readonly value: string | null;
  /** There may be no colour. */
  readonly none?: boolean;
  readonly onChange: (color: string | null) => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  const inks: readonly (readonly [string, string | null])[] = [
    ...(none ? [['None', null] as const] : []),
    ...INKS.map(([name, own]) => [name, hue(own)] as const),
  ];
  const items: readonly MenuEntry[] = [
    {
      type: 'custom',
      render: (dismiss) => (
        <Row wrap gapPx={4} style={{ layout: { width: px(186), padding: insets(4) } }}>
          {inks.map(([name, color]) => (
            <Pressable
              key={name}
              ariaLabel={t('Color: {name}', { name: localize(name) })}
              ariaPressed={color === value}
              onActivate={() => {
                onChange(color);
                dismiss();
              }}
              style={{
                layout: { padding: insets(2) },
                corners: corners(12, 'round'),
                material: new SolidMaterial(transparentColor),
              }}
            >
              <Drop color={color} size={20} chosen={color === value} />
            </Pressable>
          ))}
        </Row>
      ),
    },
  ];
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      aria-label={label}
      trigger={
        <Pressable
          ariaLabel={label}
          title={label}
          ariaExpanded={open}
          onActivate={() => setOpen(!open)}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(2),
              height: px(28),
              padding: insets(0, 5),
            },
            corners: corners(14, 'round'),
            material: new SolidMaterial(open ? colorToken('selectionHighlight') : transparentColor),
            states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
          }}
        >
          <Drop color={value} size={15} />
          <KgxIcon name="chevron-down" size={9} strokeWidth={2.4} />
        </Pressable>
      }
    />
  );
}
