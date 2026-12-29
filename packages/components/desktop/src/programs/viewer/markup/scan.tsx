/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import { LivePreview } from '@kgx/shell';
import { Box, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { showVideo, withCamera } from '../../../lock/camera.js';
import { findInk, type FoundInk } from './ink.js';

const WIDE = 480;
/** How often the picture is looked at, in milliseconds. */
const EVERY = 300;

function lookAt(video: HTMLVideoElement, canvas: HTMLCanvasElement): FoundInk | null {
  const { videoWidth, videoHeight } = video;
  if (!videoWidth || !videoHeight) return null;
  const high = Math.round((WIDE * videoHeight) / videoWidth);
  if (canvas.width !== WIDE) canvas.width = WIDE;
  if (canvas.height !== high) canvas.height = high;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(video, 0, 0, WIDE, high);
  return findInk(context.getImageData(0, 0, WIDE, high).data, WIDE, high);
}

/** Looks at a sheet of paper with the camera and tells what is written on it, until it is held. */
export function SignatureScan({
  width,
  height,
  held,
  onFound,
}: {
  readonly width: number;
  readonly height: number;
  /** What was found last stays. */
  readonly held: boolean;
  readonly onFound: (ink: FoundInk | null) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [failed, setFailed] = React.useState(false);
  const [video] = React.useState(() =>
    Object.assign(document.createElement('video'), { muted: true, playsInline: true }),
  );
  React.useEffect(() => {
    const lifetime = new AbortController();
    withCamera(
      lifetime.signal,
      async (stream, stop) => {
        video.srcObject = stream;
        try {
          await video.play();
          await new Promise<void>((resolve) =>
            stop.addEventListener('abort', () => resolve(), { once: true }),
          );
        } finally {
          video.pause();
          video.srcObject = null;
        }
      },
      undefined,
      null,
    ).catch(() => {
      if (!lifetime.signal.aborted) setFailed(true);
    });
    return () => lifetime.abort();
  }, [video]);

  const tell = React.useRef(onFound);
  tell.current = onFound;
  React.useEffect(() => {
    if (held || failed) return undefined;
    const canvas = document.createElement('canvas');
    const timer = setInterval(() => tell.current(lookAt(video, canvas)), EVERY);
    return () => clearInterval(timer);
  }, [video, held, failed]);

  const attach = React.useCallback(
    (canvas: HTMLCanvasElement) => showVideo(canvas, video),
    [video],
  );
  return (
    <Stack gapPx={6}>
      <Box
        style={{
          layout: {
            position: 'relative',
            width: px(width),
            height: px(height),
            overflow: 'hidden',
          },
          corners: corners(10, 'round'),
          material: new SolidMaterial(colorToken('controlFill')),
        }}
      >
        <LivePreview
          attach={attach}
          width={width * 2}
          height={height * 2}
          ariaLabel={t('Camera')}
        />
      </Box>
      <Text size={11} tone="secondary" role={failed ? 'alert' : undefined}>
        {failed
          ? t('No camera found')
          : t('Sign on white paper and hold it to the camera until the signature shows below.')}
      </Text>
    </Stack>
  );
}
