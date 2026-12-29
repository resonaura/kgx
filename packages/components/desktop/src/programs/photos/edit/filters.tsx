/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Image, Pressable, Row, Slider, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { encodePng } from '../../media/png.js';
import { bytesToDataUrl } from '../../media/types.js';
import { makeTinyBitmap } from '../../viewer/decode.js';
import { bakePhoto } from '../../viewer/image-ops.js';
import type { ViewerState } from '../../viewer/index.js';
import type { FilterPresetId } from '../../viewer/types.js';
import type { PhotoDesk } from '../desk.js';

const FILTERS = [
  'original',
  'vivid',
  'vivid-warm',
  'vivid-cool',
  'dramatic',
  'dramatic-warm',
  'dramatic-cool',
  'mono',
  'silver',
  'noir',
] as const satisfies readonly FilterPresetId[];
type Filter = (typeof FILTERS)[number];

/** The photo itself under every filter, with all else that was done to it. */
export function FiltersPanel({
  desk,
  state,
}: {
  readonly desk: PhotoDesk;
  readonly state: ViewerState;
}): React.ReactElement {
  const t = useTranslation();
  const { bitmap, photoEdit: edit } = state;
  const names: Readonly<Record<Filter, string>> = {
    original: t('Original'),
    vivid: t('Vivid'),
    'vivid-warm': t('Vivid Warm'),
    'vivid-cool': t('Vivid Cool'),
    dramatic: t('Dramatic'),
    'dramatic-warm': t('Dramatic Warm'),
    'dramatic-cool': t('Dramatic Cool'),
    mono: t('Mono'),
    silver: t('Silvertone'),
    noir: t('Noir'),
  };
  const { adjustments, levels, curves, selective, retouch, transform, erased, grain } = edit;
  const small = React.useMemo(() => bitmap && makeTinyBitmap(bitmap, 180), [bitmap]);
  const pictures = React.useMemo(() => {
    const made = new Map<FilterPresetId, string>();
    if (!small) return made;
    const own = { adjustments, levels, curves, selective, retouch, transform, erased, grain };
    for (const preset of FILTERS) {
      const plain = { size: { x: 1, y: 1, dpi: 72 }, markup: [], presetIntensity: 1 };
      const { pixels, width, height } = bakePhoto(small, { ...own, ...plain, preset });
      made.set(preset, bytesToDataUrl(encodePng(pixels, width, height), 'image/png'));
    }
    return made;
  }, [small, adjustments, levels, curves, selective, retouch, transform, erased, grain]);
  return (
    <Stack gapPx={12}>
      {edit.preset !== 'original' && (
        <Slider
          label={t('Intensity')}
          valueLabel={`${Math.round(edit.presetIntensity * 100)}%`}
          min={0}
          max={1}
          step={0.01}
          value={edit.presetIntensity}
          onChange={(presetIntensity) =>
            desk.updatePhotoEdit((prev) => ({ ...prev, presetIntensity }), 'intensity')
          }
          onChangeEnd={() => desk.settle()}
        />
      )}
      <Row wrap gapPx={10} role="radiogroup" ariaLabel={t('Filters')}>
        {FILTERS.map((id) => {
          const name = names[id];
          const chosen = edit.preset === id;
          const picture = pictures.get(id);
          return (
            <Pressable
              key={id}
              role="radio"
              ariaLabel={name}
              ariaChecked={chosen}
              onActivate={() => desk.filter(id)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  alignItems: 'center',
                  gap: px(5),
                  width: px(106),
                  padding: insets(0),
                },
                material: new SolidMaterial(transparentColor),
              }}
            >
              <Box
                style={{
                  layout: {
                    width: px(106),
                    height: px(74),
                    padding: insets(2),
                    overflow: 'hidden',
                  },
                  corners: corners(10, 'round'),
                  border: {
                    width: 2,
                    style: 'solid',
                    color: chosen ? colorToken('accent') : transparentColor,
                  },
                }}
              >
                <Box
                  style={{
                    layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
                    corners: corners(6, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.08)),
                  }}
                >
                  {picture && (
                    <Image
                      src={picture}
                      alt=""
                      objectFit="cover"
                      style={{ layout: { width: pct(100), height: pct(100) } }}
                    />
                  )}
                </Box>
              </Box>
              <Text
                size={11}
                weight={chosen ? 700 : 500}
                tone={chosen ? 'primary' : 'secondary'}
                style={{ typography: { align: 'center' } }}
              >
                {name}
              </Text>
            </Pressable>
          );
        })}
      </Row>
    </Stack>
  );
}
