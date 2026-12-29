/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct, px } from '@kgx/ir';
import { Box, Image } from '@kgx/ui';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';
import { bakedUrl, SCREEN } from './picture.js';

/** A photo with what was done to it, sharp enough for a whole window. */
export function SharpPicture({
  session,
  photo,
}: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
}): React.ReactElement {
  const [src, setSrc] = React.useState<string | null>(null);
  React.useEffect(() => {
    let here = true;
    bakedUrl(session, photo, photo.edit, SCREEN).then(
      (url) => here && setSrc(url),
      () => undefined,
    );
    return () => {
      here = false;
    };
  }, [session, photo]);
  return (
    <Box style={{ layout: { width: pct(100), height: pct(100), minHeight: px(0) } }}>
      {src !== null && (
        <Image
          src={src}
          alt={photo.filename}
          objectFit="contain"
          style={{ layout: { width: pct(100), height: pct(100) } }}
        />
      )}
    </Box>
  );
}
