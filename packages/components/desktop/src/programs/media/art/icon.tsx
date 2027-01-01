/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Box } from '@kgx/ui';
import { px } from '@kgx/ir';
import { Listen } from '../listen.js';
import { audioMime, mediaKindOf, type MediaBridge } from '../types.js';
import { isDocument } from '../preview.js';
import { FileThumbnail } from '../thumbnails.js';
import { FileArt } from './paper.js';
import { AudioButton } from './button.js';

type Base = { readonly name: string; readonly size: number };
type Props = Base & {
  readonly id: string;
  readonly media: MediaBridge | undefined;
  readonly fileBytes?: number | undefined;
  readonly revision?: number | undefined;
};
export function EntryArt({ id, name, size, media, revision, fileBytes }: Props) {
  if (!media) return <FileArt name={name} size={size} />;
  if (audioMime(name))
    return (
      <AudioArt key={id + ':' + String(revision)} id={id} name={name} media={media} size={size} />
    );
  const kind = mediaKindOf(name);
  if (
    size > 20 &&
    (kind === 'image' ||
      kind === 'video' ||
      kind === 'pdf' ||
      (size >= 96 && (kind === 'text' || isDocument(name))))
  )
    return (
      <FileThumbnail
        fileBytes={fileBytes}
        id={id}
        name={name}
        size={size}
        bridge={media}
        revision={revision ?? 0}
      />
    );
  return <FileArt name={name} size={size} />;
}

function AudioArt({ id, name, size, media }: Props & { readonly media: MediaBridge }) {
  const [hover, show] = React.useState(false);
  const [opened, open] = React.useState(false);
  return (
    <Box
      dataKind="file-audio"
      onPointerEnter={() => show(true)}
      onPointerLeave={() => show(false)}
      onFocusCapture={() => show(true)}
      onBlurCapture={() => show(false)}
      style={{
        layout: { position: 'relative', width: px(size), height: px(size), flexShrink: 0 },
        pointerEvents: 'auto',
      }}
    >
      <FileArt name={name} size={size} />
      {opened ? (
        <Listen
          source={media.moviePath?.(id) ?? id}
          media={media}
          width={size}
          name={name}
          inline={{ hover, close: () => open(false) }}
        />
      ) : hover ? (
        <AudioButton size={size} toggle={() => open(true)} />
      ) : null}
    </Box>
  );
}
