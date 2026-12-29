/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, CanvasSurface, Pressable, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { Strip } from '../../media/strip.js';
import { asCanvasLike, presentCanvas } from '../../media/types.js';
import type { DecodedBitmap } from '../image-ops.js';
import { Heading, type PartProps } from './parts.js';

const ITEM = 140;
const SIDE = 96;

function Small({
  width,
  height,
  read,
}: {
  readonly width: number;
  readonly height: number;
  readonly read: () => Promise<DecodedBitmap | null>;
}): React.ReactElement {
  // A small one is shown as small as it is.
  const scale = Math.min(1, SIDE / Math.max(width, height));
  const [wide, high] = [Math.max(1, width * scale), Math.max(1, height * scale)];
  const canvas = React.useRef<unknown>(null);
  const [bitmap, setBitmap] = React.useState<DecodedBitmap | null>(null);
  const wanted = React.useRef(read);
  React.useEffect(() => {
    let here = true;
    wanted.current().then(
      (next) => here && setBitmap(next),
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, []);
  const paint = React.useCallback(
    (node: unknown): void => {
      const to = asCanvasLike(node);
      const source = bitmap?.whole?.source;
      const context = to?.getContext('2d');
      if (!to || !source || !context) return;
      to.width = Math.ceil(wide * 2);
      to.height = Math.ceil(high * 2);
      context.drawImage(source, 0, 0, to.width, to.height);
      presentCanvas(to);
    },
    [bitmap, wide, high],
  );
  React.useLayoutEffect(() => paint(canvas.current), [paint]);
  return (
    <CanvasSurface
      canvasRef={canvas}
      onCanvasReady={paint}
      width={wide}
      height={high}
      style={{
        layout: { width: px(wide), height: px(high) },
        material: new SolidMaterial(transparentColor),
        pointerEvents: 'none',
      }}
    />
  );
}

/** All the pictures of a file that has several: sizes of an icon, or pages of a scan. */
export function FrameStrip({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const frames = state.bitmap?.among ?? [];
  const shown = state.bitmap?.part ?? 0;
  const { length } = frames;
  const heights = React.useMemo(() => Array.from({ length }, () => ITEM), [length]);
  return (
    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
      <Heading>{t('ITEMS ({count})', { count: length })}</Heading>
      <Strip heights={heights} shown={shown}>
        {(index) => {
          const frame = frames[index];
          if (!frame) return null;
          const active = index === shown;
          const size = `${frame.width} × ${frame.height}`;
          return (
            <Box style={{ layout: { padding: insets(0, 10) } }}>
              <Pressable
                ariaLabel={size}
                ariaPressed={active}
                onActivate={() => void session.showPicture(index)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: px(6),
                    height: px(ITEM - 8),
                    width: pct(100),
                    padding: insets(6),
                  },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : transparentColor,
                  ),
                  border: {
                    width: active ? 1.5 : 0,
                    style: 'solid',
                    color: active ? colorToken('accent') : transparentColor,
                  },
                }}
              >
                <Small
                  key={`${state.activeId}:${index}`}
                  width={frame.width}
                  height={frame.height}
                  read={() => session.pictureOf(index, SIDE * 2)}
                />
                <Text size={11} weight={active ? 600 : 400} tone={active ? 'primary' : 'secondary'}>
                  {size}
                </Text>
              </Pressable>
            </Box>
          );
        }}
      </Strip>
    </Stack>
  );
}
