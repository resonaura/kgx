/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Stack } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { HistogramView } from '../../viewer/inspect/film.js';
import { shiftsOf } from '../../viewer/grade/hues.js';
import { areCurvesPlain, PLAIN_CURVES, PLAIN_LEVELS } from '../../viewer/grade/tones.js';
import type { ViewerState } from '../../viewer/index.js';
import type { ColorAdjustments } from '../../viewer/types.js';
import type { PhotoDesk } from '../desk.js';
import { PHOTO_ICONS } from '../icons.js';
import { isTouched, Knob, resetKeys, Section } from './section.js';
import { CurvesPart, LevelsPart } from './tones.js';
import { BalanceTool, RetouchPart, SelectivePart, type InHand } from './tools.js';

type Key = keyof ColorAdjustments;

/** Light and colour of the photo, a part under another one. */
export function AdjustPanel({
  desk,
  state,
  hand,
}: {
  readonly desk: PhotoDesk;
  readonly state: ViewerState;
  readonly hand: InHand;
}): React.ReactElement {
  const t = useTranslation();
  const { photoEdit: edit, histogram } = state;
  const { curves, levels, selective, retouch } = edit;
  const knobs = (rows: readonly (readonly [Key, string, (0 | -100)?])[]) =>
    rows.map(([name, label, min]) => (
      <Knob key={name} desk={desk} edit={edit} name={name} label={label} min={min ?? -100} />
    ));
  const part = (
    title: string,
    icon: keyof typeof PHOTO_ICONS,
    rows: readonly (readonly [Key, string, (0 | -100)?])[],
    more: {
      readonly open?: boolean;
      readonly onAuto?: () => void;
      readonly above?: React.ReactNode;
    } = {},
  ) => {
    const keys = rows.map(([key]) => key);
    return (
      <Section
        title={title}
        icon={PHOTO_ICONS[icon]}
        changed={isTouched(edit, keys)}
        onReset={() => resetKeys(desk, keys)}
        {...(more.open ? { open: true } : {})}
        {...(more.onAuto ? { onAuto: more.onAuto } : {})}
      >
        {more.above}
        {knobs(rows)}
      </Section>
    );
  };
  return (
    <Stack gapPx={0}>
      <HistogramView histogram={histogram} />
      {part(
        t('Light'),
        'light',
        [
          ['light', t('All of the Light')],
          ['brilliance', t('Brilliance')],
          ['exposure', t('Exposure')],
          ['highlights', t('Highlights')],
          ['shadows', t('Shadows')],
          ['brightness', t('Brightness')],
          ['contrast', t('Contrast')],
          ['blackPoint', t('Black Point')],
        ],
        { open: true, onAuto: () => desk.autoLight() },
      )}
      {part(
        t('Color'),
        'color',
        [
          ['color', t('All of the Color')],
          ['saturation', t('Saturation')],
          ['vibrance', t('Vibrance')],
          ['chroma', t('Contrast')],
          ['cast', t('Cast')],
        ],
        { open: true, onAuto: () => desk.autoColor() },
      )}
      {part(
        t('Black & White'),
        'mono',
        [
          ['monochrome', t('Intensity'), 0],
          ['neutrals', t('Neutrals')],
          ['tone', t('Tone')],
        ],
        { onAuto: () => desk.adjust({ monochrome: 100, tone: 12 }) },
      )}
      <Section
        title={t('Retouch')}
        icon={PHOTO_ICONS.brush}
        changed={retouch.length > 0}
        onReset={() => desk.updatePhotoEdit((prev) => ({ ...prev, retouch: [] }))}
      >
        <RetouchPart hand={hand} />
      </Section>
      {part(
        t('White Balance'),
        'dropper',
        [
          ['warmth', t('Temperature')],
          ['tint', t('Tint')],
        ],
        { above: <BalanceTool hand={hand} /> },
      )}
      <Section
        title={t('Curves')}
        icon={PHOTO_ICONS.curves}
        changed={!areCurvesPlain(curves)}
        onAuto={() => desk.autoCurves()}
        onReset={() => desk.updatePhotoEdit((prev) => ({ ...prev, curves: PLAIN_CURVES }))}
      >
        <CurvesPart desk={desk} curves={curves} histogram={histogram} />
      </Section>
      <Section
        title={t('Levels')}
        icon={PHOTO_ICONS.levels}
        changed={levels.black !== 0 || levels.middle !== 1 || levels.white !== 255}
        onAuto={() => desk.autoLevels()}
        onReset={() => desk.updatePhotoEdit((prev) => ({ ...prev, levels: PLAIN_LEVELS }))}
      >
        <LevelsPart desk={desk} levels={levels} histogram={histogram} />
      </Section>
      {part(t('Definition'), 'definition', [['clarity', t('Definition'), 0]], {
        onAuto: () => desk.adjust({ clarity: 20 }),
      })}
      <Section
        title={t('Selective Color')}
        icon={PHOTO_ICONS.selective}
        changed={shiftsOf(selective) !== null}
        onReset={() => desk.updatePhotoEdit((prev) => ({ ...prev, selective: [] }))}
      >
        <SelectivePart desk={desk} edit={edit} hand={hand} />
      </Section>
      {part(t('Noise Reduction'), 'noise', [['noise', t('Noise Reduction'), 0]], {
        onAuto: () => desk.adjust({ noise: 30 }),
      })}
      {part(t('Sharpen'), 'sharpen', [['sharpness', t('Sharpness'), 0]], {
        onAuto: () => desk.adjust({ sharpness: 25 }),
      })}
      {part(t('Vignette'), 'vignette', [['vignette', t('Vignette')]], {
        onAuto: () => desk.adjust({ vignette: 30 }),
      })}
    </Stack>
  );
}
