/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { ActionMenu, KgxIcon, Pressable, type FileEntry, type MenuEntry } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { decodeImageBytes } from '../viewer/decode.js';
import { encodePng } from './png.js';
import { isApp } from './quickview-app.js';
import { mediaKindOf, mimeOf, type MediaBridge } from './types.js';

/** The sheet of the browser or the device, where it has one that takes this. */
async function handOver(data: ShareData): Promise<void> {
  try {
    await navigator.share(data);
  } catch (error) {
    // The person has closed the sheet, which is an answer too.
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
  }
}

/** Gives what is shown to somebody else. */
export function ShareButton({
  entry,
  media,
}: {
  readonly entry: FileEntry;
  readonly media: MediaBridge;
}): React.ReactElement {
  const t = useTranslation();
  const [open, setOpen] = React.useState(false);
  const { id, name, type } = entry;
  const readable = type === 'file' && !isApp(entry);
  const fileOf = async (): Promise<File> =>
    new File([(await media.read(id)).slice()], name, { type: mimeOf(name) });
  const items: readonly MenuEntry[] = [
    ...(readable && mediaKindOf(name) === 'image'
      ? [
          {
            label: t('Copy Picture'),
            onSelect: () => {
              // Handed over as a promise: some browsers want the clipboard asked for at once.
              const picture = media.read(id).then(async (bytes) => {
                const { pixels, width, height } = await decodeImageBytes(bytes, name);
                const png = encodePng(new Uint8Array(pixels), width, height);
                return new Blob([png.slice()], { type: 'image/png' });
              });
              void navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
            },
          },
        ]
      : []),
    { label: t('Copy Name'), onSelect: () => void navigator.clipboard.writeText(name) },
    ...(readable && media.exportLocal
      ? [
          {
            label: t('Save a Copy…'),
            onSelect: () =>
              void media.read(id).then((bytes) => media.exportLocal?.(name, bytes, mimeOf(name))),
          },
        ]
      : []),
    ...(typeof navigator.share === 'function'
      ? [
          'separator' as const,
          {
            label: t('Share…'),
            onSelect: () =>
              void (readable
                ? fileOf().then((file) => handOver({ files: [file], title: name }))
                : handOver({ title: name, text: name })),
          },
        ]
      : []),
  ];
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      align="end"
      aria-label={t('Share')}
      trigger={
        <Pressable
          ariaLabel={t('Share')}
          title={t('Share')}
          ariaExpanded={open}
          onActivate={() => setOpen(!open)}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(28),
              height: px(28),
              padding: insets(0),
            },
            corners: corners(14, 'round'),
            material: new SolidMaterial(open ? colorToken('selectionHighlight') : transparentColor),
            states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
          }}
        >
          <KgxIcon name="share" size={15} />
        </Pressable>
      }
    />
  );
}
