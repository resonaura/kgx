/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, pct, SolidMaterial } from '@kgx/ir';
import { Box, Image, KgxIcon } from '@kgx/ui';
import { encodePng } from '../../media/png.js';
import { useThumbnail } from '../../media/thumb-cache.js';
import { bytesToDataUrl, type MediaBridge } from '../../media/types.js';
import { decodeImageBytes } from '../../viewer/decode.js';
import { bakePhoto } from '../../viewer/image-ops.js';
import type { PhotoEditState } from '../../viewer/types.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession } from '../session.js';

/** Sharp in the largest tile there is, and no larger. */
const SIDE = 420;
/** What edits are made on: grain and blur are measured against it. */
const WORKED_ON = 1280;
const KEPT = 160;

/** Sharp over a whole window. */
export const SCREEN = 1600;

const baked = new Map<PhotoEditState, string>();

/** A photo with an edit in it, no longer than `longest`. */
export async function bakedUrl(
  session: PhotosSession,
  photo: LibraryPhoto,
  edit: PhotoEditState | null,
  longest: number,
): Promise<string> {
  const small = await decodeImageBytes(await session.bytesOf(photo), photo.filename, longest);
  if (!edit)
    return bytesToDataUrl(
      encodePng(new Uint8Array(small.pixels), small.width, small.height),
      'image/png',
    );
  const whole = small.whole ?? small;
  const long = Math.max(whole.width, whole.height);
  const scale = Math.max(small.width, small.height) / Math.min(long, WORKED_ON);
  const { pixels, width, height } = bakePhoto(small, edit, Math.min(1, scale));
  return bytesToDataUrl(encodePng(pixels, width, height), 'image/png');
}

async function bake(session: PhotosSession, photo: LibraryPhoto, edit: PhotoEditState) {
  const known = baked.get(edit);
  if (known) return known;
  const url = await bakedUrl(session, photo, edit, SIDE);
  baked.set(edit, url);
  for (const old of baked.keys()) {
    if (baked.size <= KEPT) break;
    baked.delete(old);
  }
  return url;
}

type Fit = 'cover' | 'contain';

function Shown({ src, name, fit }: { src: string | undefined; name: string; fit: Fit }) {
  if (src)
    return (
      <Image
        src={src}
        alt={name}
        objectFit={fit}
        style={{ layout: { width: pct(100), height: pct(100) } }}
      />
    );
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: pct(100),
          height: pct(100),
        },
        material: new SolidMaterial(colorToken('textPrimary', 0.06)),
      }}
    >
      <KgxIcon name="image" size={18} color={colorToken('textMuted')} />
    </Box>
  );
}

function LocalPicture({
  fileBytes,
  path,
  name,
  media,
  fit,
}: {
  readonly fileBytes?: number | undefined;
  readonly path: string;
  readonly name: string;
  readonly media: MediaBridge;
  readonly fit: Fit;
}) {
  return <Shown src={useThumbnail(path, name, media, 0, fileBytes)?.src} name={name} fit={fit} />;
}

/** One that has to be fetched or made first, with bounded automatic retry on transient failure. */
function MadePicture({
  make,
  first,
  name,
  fit,
}: {
  readonly make: () => Promise<string | null | undefined>;
  readonly first: string | undefined;
  readonly name: string;
  readonly fit: Fit;
}) {
  const [src, setSrc] = React.useState(first);
  React.useEffect(() => {
    if (first !== undefined) setSrc(first);
  }, [first]);
  React.useEffect(() => {
    if (first !== undefined) return;
    let here = true;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const attempt = (triesLeft: number): void => {
      make().then(
        (url) => {
          if (!here) return;
          if (url) {
            setSrc(url);
          } else if (triesLeft > 0) {
            retryTimer = setTimeout(() => attempt(triesLeft - 1), triesLeft === 2 ? 750 : 2400);
          }
        },
        () => {
          if (here && triesLeft > 0) {
            retryTimer = setTimeout(() => attempt(triesLeft - 1), triesLeft === 2 ? 750 : 2400);
          }
        },
      );
    };
    attempt(2);
    return () => {
      here = false;
      clearTimeout(retryTimer);
    };
    // Another photo is another picture: they have keys.
  }, [first]);
  return <Shown src={src} name={name} fit={fit} />;
}

let edits = 0;
const numbers = new WeakMap<PhotoEditState, number>();
function numberOf(edit: PhotoEditState): number {
  const known = numbers.get(edit);
  if (known !== undefined) return known;
  edits += 1;
  numbers.set(edit, edits);
  return edits;
}

/** A photo as it looks now, small, over all of the box that it is in. */
export const PhotoPicture = React.memo(function PhotoPicture({
  session,
  photo,
  fit = 'cover',
}: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
  readonly fit?: Fit;
}): React.ReactElement {
  const { edit, filename, localPath, id } = photo;
  if (edit && photo.mediaType === 'image')
    return (
      <MadePicture
        key={`${id}:${numberOf(edit)}`}
        first={baked.get(edit)}
        make={() => bake(session, photo, edit)}
        name={filename}
        fit={fit}
      />
    );
  if (localPath !== undefined && session.media)
    return (
      <LocalPicture
        fileBytes={photo.fileSize}
        path={localPath}
        name={filename}
        media={session.media}
        fit={fit}
      />
    );
  return (
    <MadePicture
      key={`${id}:${photo.hidden ? 'h' : 'v'}`}
      first={session.peekThumbnail(photo)}
      make={() => session.resolveThumbnail(photo, photo.hidden)}
      name={filename}
      fit={fit}
    />
  );
});
