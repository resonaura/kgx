/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, SegmentedControl, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { stageNaturalSize } from '../../viewer/stage/draw.js';
import type { ViewerState } from '../../viewer/index.js';
import type { PhotoDesk } from '../desk.js';
import { PHOTO_ICONS } from '../icons.js';
import { Dial } from './dial.js';

type Lean = 'straighten' | 'vertical' | 'horizontal';

/** The frame of the photo: its shape, how the photo stands in it, and from which side it is seen. */
export function CropPanel({
  desk,
  state,
}: {
  readonly desk: PhotoDesk;
  readonly state: ViewerState;
}): React.ReactElement {
  const t = useTranslation();
  const [lean, setLean] = React.useState<Lean>('straighten');
  const { transform } = state.photoEdit;
  const { width, height } = stageNaturalSize(state);
  const upright = state.cropShape === null ? height > width : state.cropShape < 1;
  const shapes: readonly (readonly [string, number | null])[] = [
    [t('Freeform'), null],
    [t('Original'), width / height],
    [t('Square'), 1],
    ...(
      [
        [16, 9],
        [4, 3],
        [3, 2],
        [5, 4],
      ] as const
    ).map(([long, short]): readonly [string, number] =>
      upright ? [`${short}:${long}`, short / long] : [`${long}:${short}`, long / short],
    ),
  ];
  const isOwn = (shape: number | null): boolean =>
    shape === null || state.cropShape === null
      ? shape === state.cropShape
      : Math.abs(shape - state.cropShape) < 0.0005;
  // The shape of the photo itself can be one of the others, and only one is chosen.
  const chosen = shapes.findIndex(([, shape]) => isOwn(shape));
  const leans = {
    straighten: t('Straighten'),
    vertical: t('Vertical'),
    horizontal: t('Horizontal'),
  } as const;
  const touched = (Object.keys(leans) as Lean[]).some((key) => transform[key] !== 0);
  return (
    <Stack gapPx={16}>
      <Stack gapPx={10}>
        <SegmentedControl<Lean>
          even
          size="sm"
          aria-label={t('Straighten and Perspective')}
          value={lean}
          onChange={setLean}
          items={(Object.keys(leans) as Lean[]).map((value) => ({ value, label: leans[value] }))}
        />
        <Dial
          label={leans[lean]}
          value={transform[lean]}
          reach={45}
          onTurn={(value) => desk.lean(lean, value)}
          onLetGo={() => desk.settle()}
        />
      </Stack>
      <Row gapPx={8}>
        <Button
          size="sm"
          onClick={() => desk.flip('h')}
          icon={<KgxIcon icon={PHOTO_ICONS.flip} size={14} />}
        >
          {t('Flip')}
        </Button>
        <Button
          size="sm"
          onClick={() => desk.rotate(-90)}
          icon={<KgxIcon icon={PHOTO_ICONS.turn} size={14} />}
        >
          {t('Rotate')}
        </Button>
      </Row>
      <Stack gapPx={2}>
        <Row justify="between" align="center" style={{ layout: { height: px(28) } }}>
          <Text size={12} weight={700} tone="secondary">
            {t('Aspect Ratio')}
          </Text>
          <Button
            size="sm"
            variant="plain"
            disabled={state.cropShape === null || state.cropShape === 1}
            onClick={() => state.cropShape && desk.shape(1 / state.cropShape)}
          >
            {upright ? t('Make Landscape') : t('Make Portrait')}
          </Button>
        </Row>
        <Box role="radiogroup" ariaLabel={t('Aspect Ratio')}>
          {shapes.map(([name, shape], index) => (
            <Pressable
              key={name}
              role="radio"
              ariaLabel={name}
              ariaChecked={index === chosen}
              onActivate={() => desk.shape(shape)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: 'between',
                  width: pct(100),
                  height: px(28),
                  padding: insets(0, 10),
                },
                corners: corners(8, 'round'),
                material: new SolidMaterial(
                  index === chosen ? colorToken('textPrimary', 0.1) : transparentColor,
                ),
                states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.07)) } },
              }}
            >
              <Text size={13} weight={index === chosen ? 600 : 400}>
                {name}
              </Text>
              {index === chosen && <KgxIcon name="check" size={13} color={colorToken('accent')} />}
            </Pressable>
          ))}
        </Box>
      </Stack>
      <Button
        size="sm"
        fullWidth
        disabled={
          !touched &&
          state.cropDraft.width > 0.998 &&
          state.cropDraft.height > 0.998 &&
          state.cropShape === null
        }
        onClick={() => desk.resetFrame()}
      >
        {t('Reset')}
      </Button>
    </Stack>
  );
}
