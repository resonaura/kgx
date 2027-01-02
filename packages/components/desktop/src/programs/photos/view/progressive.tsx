/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import { Box, Image } from '@kgx/ui';
import { insets, pct } from '@kgx/ir';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { PhotoPicture } from './picture.js';

/** Only request the intermediate rendition when the full-size image misses the fast path. */
export function Progressive({
  photo,
  session,
}: {
  readonly photo: LibraryPhoto;
  readonly session: PhotosSession;
}) {
  const [src, setSrc] = React.useState<string>();
  React.useEffect(() => {
    if (photo.localPath || photo.edit || photo.mediaType !== 'image') return;
    const controller = new AbortController();
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const load = (triesLeft: number): void => {
      void session.preview(photo, controller.signal).then((url) => {
        if (controller.signal.aborted) return;
        if (url) setSrc(url);
        else if (triesLeft > 0) retryTimer = setTimeout(() => load(triesLeft - 1), 650);
      });
    };
    const delay = setTimeout(() => load(1), 15);
    return () => {
      clearTimeout(delay);
      clearTimeout(retryTimer);
      controller.abort();
    };
  }, [photo, session]);
  return (
    <Box
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100) },
        pointerEvents: 'none',
      }}
    >
      <PhotoPicture session={session} photo={photo} fit="contain" />
      {src && (
        <Image
          src={src}
          alt=""
          ariaHidden
          objectFit="contain"
          style={{
            layout: { position: 'absolute', inset: insets(0), width: pct(100), height: pct(100) },
          }}
        />
      )}
    </Box>
  );
}
