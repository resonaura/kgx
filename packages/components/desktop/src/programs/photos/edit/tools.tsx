/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  px,
  rgba,
  type ColorValue,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { Button, KgxIcon, Pressable, Row, Slider, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { StageBrush } from '../../viewer/stage/brush.js';
import type { PhotoEditState } from '../../viewer/types.js';
import type { PhotoDesk } from '../desk.js';
import { PHOTO_ICONS } from '../icons.js';

/** What the pointer does on the photo until it is put away. */
export type Tool = 'retouch' | 'balance' | 'hue';
export interface InHand {
  readonly tool: Tool | null;
  readonly take: (tool: Tool | null) => void;
  /** How wide the brush is on the screen. */
  readonly size: number;
  readonly resize: (size: number) => void;
  /** The colour that the sliders of one colour are about, 0..360. */
  readonly hue: number;
  readonly choose: (hue: number) => void;
}

export function brushOf(desk: PhotoDesk, hand: InHand): StageBrush | undefined {
  const { tool, size } = hand;
  if (tool === 'retouch') return { size, use: (line, reach) => desk.heal(line, reach) };
  if (tool === null) return undefined;
  return {
    size: 0,
    use: (line) => {
      const at = line.at(-1);
      if (!at) return;
      if (tool === 'balance') desk.balance(at);
      else {
        const hue = desk.hueAt(at);
        if (hue !== null) hand.choose(Math.round(hue));
      }
      hand.take(null);
    },
  };
}

function ToolButton({
  hand,
  tool,
  icon,
  label,
}: {
  readonly hand: InHand;
  readonly tool: Tool;
  readonly icon: keyof typeof PHOTO_ICONS;
  readonly label: string;
}) {
  const on = hand.tool === tool;
  return (
    <Button
      size="sm"
      variant={on ? 'primary' : 'secondary'}
      aria-pressed={on}
      onClick={() => hand.take(on ? null : tool)}
      icon={<KgxIcon icon={PHOTO_ICONS[icon]} size={14} />}
    >
      {label}
    </Button>
  );
}

export function RetouchPart({ hand }: { readonly hand: InHand }): React.ReactElement {
  const t = useTranslation();
  return (
    <>
      <Slider
        label={t('Brush Size')}
        valueLabel={String(hand.size)}
        min={8}
        max={120}
        step={1}
        value={hand.size}
        onChange={hand.resize}
      />
      <Text size={11} tone="secondary">
        {t('Brush over what is not to be there. It is covered with what lies around it.')}
      </Text>
      <ToolButton hand={hand} tool="retouch" icon="brush" label={t('Retouch')} />
    </>
  );
}

export function BalanceTool({ hand }: { readonly hand: InHand }): React.ReactElement {
  const t = useTranslation();
  return (
    <>
      <ToolButton hand={hand} tool="balance" icon="dropper" label={t('Choose Neutral Gray')} />
      {hand.tool === 'balance' && (
        <Text size={11} tone="secondary">
          {t('Click something in the photo that is gray or white.')}
        </Text>
      )}
    </>
  );
}

/** A colour of the wheel as it is known by name: strong, and neither light nor dark. */
function inkOf(hue: number): ColorValue {
  const part = (shift: number): number => {
    const at = (shift + hue / 30) % 12;
    return 255 * (0.54 - 0.34 * Math.max(-1, Math.min(at - 3, 9 - at, 1)));
  };
  return rgba(part(0), part(8), part(4));
}

const WHEEL = [0, 45, 120, 180, 220, 300] as const;

/** One colour of the photo at a time: another one, a stronger or a lighter one. */
export function SelectivePart({
  desk,
  edit,
  hand,
}: {
  readonly desk: PhotoDesk;
  readonly edit: PhotoEditState;
  readonly hand: InHand;
}): React.ReactElement {
  const t = useTranslation();
  const { hue } = hand;
  const own = edit.selective.find((one) => one.hue === hue);
  const hues = [...new Set([...WHEEL, ...edit.selective.map((one) => one.hue), hue])].toSorted(
    (a, b) => a - b,
  );
  const names: Readonly<Record<number, string>> = {
    0: t('Red'),
    45: t('Yellow'),
    120: t('Green'),
    180: t('Cyan'),
    220: t('Blue'),
    300: t('Magenta'),
  };
  return (
    <>
      <Row gapPx={7} align="center" wrap role="radiogroup" ariaLabel={t('Selective Color')}>
        {hues.map((one) => {
          const chosen = one === hue;
          const used = edit.selective.some(
            (at) => at.hue === one && (at.turn !== 0 || at.saturation !== 0 || at.brightness !== 0),
          );
          return (
            <Pressable
              key={one}
              role="radio"
              ariaLabel={names[one] ?? t('Hue {degrees}°', { degrees: one })}
              ariaChecked={chosen}
              onActivate={() => hand.choose(one)}
              style={{
                layout: { width: px(26), height: px(26), flexShrink: 0 },
                corners: corners(used ? 8 : 13, 'round'),
                // The colour itself is what is chosen here, so no token stands for it.
                material: new SolidMaterial(inkOf(one)),
                border: {
                  width: 2.5,
                  style: 'solid',
                  color: chosen ? colorToken('textPrimary') : transparentColor,
                },
              }}
            />
          );
        })}
      </Row>
      <ToolButton hand={hand} tool="hue" icon="dropper" label={t('Choose a Color in the Photo')} />
      {(
        [
          ['turn', t('Hue'), -60, 60],
          ['saturation', t('Saturation'), -100, 100],
          ['brightness', t('Luminance'), -100, 100],
          ['range', t('Range'), 10, 90],
        ] as const
      ).map(([key, label, min, max]) => {
        const value = own?.[key] ?? (key === 'range' ? 40 : 0);
        return (
          <Slider
            key={key}
            label={label}
            valueLabel={String(Math.round(value))}
            min={min}
            max={max}
            step={1}
            neutralValue={min < 0 ? 0 : undefined}
            value={value}
            onChange={(next) => desk.shift(hue, { [key]: next })}
            onChangeEnd={(next) => desk.shift(hue, { [key]: next }, true)}
          />
        );
      })}
    </>
  );
}
