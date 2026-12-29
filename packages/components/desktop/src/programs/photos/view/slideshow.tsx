/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { PhotosSession } from '../session.js';
import { photoName } from './names.js';
import { SharpPicture } from './sharp.js';

const LASTS_MS = 4000;
const INK = rgba(255, 255, 255, 0.94);

/** Photos one after another over the whole window, each of them slowly coming nearer. */
export function Slideshow({
  session,
  ids,
}: {
  readonly session: PhotosSession;
  readonly ids: readonly string[];
}): React.ReactElement | null {
  const t = useTranslation();
  const [at, setAt] = React.useState(0);
  const [playing, setPlaying] = React.useState(true);
  const photos = ids.flatMap((id) => {
    const photo = session.photo(id);
    return photo?.mediaType === 'image' ? [photo] : [];
  });
  const count = photos.length;
  React.useEffect(() => {
    if (!playing || count < 2) return;
    const timer = setTimeout(() => setAt((at + 1) % count), LASTS_MS);
    return () => clearTimeout(timer);
  }, [playing, at, count]);
  const photo = photos[at];
  const next = photos[(at + 1) % Math.max(1, count)];
  const close = (): void => session.set({ slideshow: null });
  React.useEffect(() => {
    if (count === 0) close();
    // A slideshow of nothing ends before it starts.
  }, [count]);
  if (!photo) return null;
  const step = (by: number): void => setAt((at + by + count) % count);
  const key = (
    label: string,
    name: 'chevron-left' | 'chevron-right' | 'pause' | 'play' | 'close',
    press: () => void,
  ) => (
    <Pressable
      ariaLabel={label}
      title={label}
      onActivate={press}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(38),
          height: px(34),
          padding: insets(0),
        },
        corners: corners(17, 'round'),
        material: new SolidMaterial(rgba(255, 255, 255, 0)),
        states: { hover: { material: new SolidMaterial(rgba(255, 255, 255, 0.16)) } },
      }}
    >
      <KgxIcon name={name} size={17} color={INK} />
    </Pressable>
  );
  return (
    <Box
      dataKind="photos-slideshow"
      role="dialog"
      ariaLabel={t('Slideshow')}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(0), top: px(0) },
          width: pct(100),
          height: pct(100),
          zIndex: 60,
          overflow: 'hidden',
        },
        material: new SolidMaterial(rgba(0, 0, 0)),
      }}
    >
      <Box
        key={photo.id}
        ariaLabel={photoName(photo)}
        motion={{
          initial: { opacity: 0, scale: 1 },
          animate: { opacity: 1, scale: 1 },
          durationMs: 700,
          ease: 'easeOut',
        }}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      >
        <SharpPicture session={session} photo={photo} />
      </Box>
      {/* The next one is made while this one is seen. */}
      {next && next.id !== photo.id && (
        <Box
          key={`next:${next.id}`}
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(-4), top: px(-4) },
              width: px(2),
              height: px(2),
            },
            opacity: 0,
            pointerEvents: 'none',
          }}
        >
          <SharpPicture session={session} photo={next} />
        </Box>
      )}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), right: px(0), bottom: px(22) },
            display: 'flex',
            justifyContent: 'center',
          },
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', gap: px(2), padding: insets(3) },
            corners: corners(99, 'round'),
            material: new SolidMaterial(rgba(28, 28, 32, 0.78)),
          }}
        >
          {key(t('Previous'), 'chevron-left', () => step(-1))}
          {key(playing ? t('Pause') : t('Play'), playing ? 'pause' : 'play', () =>
            setPlaying(!playing),
          )}
          {key(t('Next'), 'chevron-right', () => step(1))}
          {key(t('End Slideshow'), 'close', close)}
        </Box>
      </Box>
    </Box>
  );
}
