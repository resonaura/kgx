/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Image,
  KgxIcon,
  Pressable,
  Text,
  formatFileSize,
  useUiLanguage,
} from '@kgx/ui';
import type { Attachment } from '../library/types.js';
import type { FileBlock } from '../text/types.js';
import { CLEAR, ACCENT } from './look.js';
import { useTranslation } from '../../../locale/i18n.js';

export const isPicture = ({ mime }: Attachment): boolean => mime.startsWith('image/');

function iconForFile(file: Attachment): React.ComponentProps<typeof KgxIcon>['name'] {
  if (file.mime === 'application/pdf' || /\.pdf$/i.test(file.name)) return 'file-text';
  if (file.mime.startsWith('audio/')) return 'music';
  if (file.mime.startsWith('video/')) return 'film';
  if (/word|document|text|markdown|csv|sheet|presentation/i.test(file.mime)) return 'file-text';
  if (/zip|archive|tar|gzip/i.test(file.mime)) return 'archive';
  return 'file';
}

export function FileCard({
  file,
  onOpen,
}: {
  readonly file: Attachment;
  readonly onOpen?: () => void;
}) {
  const language = useUiLanguage();
  const content = (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(10),
          padding: insets(10, 14),
          minWidth: px(0),
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        ...(onOpen
          ? { states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.14)) } } }
          : {}),
      }}
    >
      <KgxIcon
        name={iconForFile(file)}
        size={26}
        strokeWidth={1.5}
        color={colorToken('textSecondary')}
      />
      <Box style={{ layout: { minWidth: px(0) } }}>
        <Text tone="primary" size={13} weight={600} style={{ typography: { truncate: true } }}>
          {file.name}
        </Text>
        <Text tone="secondary" size={11}>
          {formatFileSize(file.size, language)}
        </Text>
      </Box>
    </Box>
  );
  return onOpen ? (
    <Pressable ariaLabel={file.name} onActivate={onOpen}>
      {content}
    </Pressable>
  ) : (
    content
  );
}

const LARGE = 460;
const SMALL = 180;

/** A picture shows itself, any other file its name. */
export function FileView({
  block,
  file,
  chosen,
  readOnly,
  onSmall,
  onOpen,
  onSave,
  onRemove,
}: {
  readonly block: FileBlock;
  readonly file: Attachment | undefined;
  readonly chosen: boolean;
  readonly readOnly: boolean;
  readonly onSmall: (small: boolean) => void;
  readonly onOpen?: () => void;
  readonly onSave: () => void;
  readonly onRemove: () => void;
}) {
  const t = useTranslation();
  const [shape, setShape] = React.useState<readonly [number, number]>([4, 3]);
  const [wide, high] = shape;
  const width = Math.min(block.small ? SMALL : LARGE, Math.max(wide, 40));
  return (
    <Box
      dataKind="notes-file"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'start',
          gap: px(4),
          width: pct(100),
          padding: insets(6, 0),
        },
      }}
    >
      <Box
        style={{
          layout: { minWidth: px(0), flexShrink: 1, padding: insets(2) },
          corners: corners(12, 'superellipse', 1.4),
          border: { width: 2, style: 'solid', color: chosen ? ACCENT : CLEAR },
        }}
      >
        {!file ? (
          <Text tone="muted" size={13}>
            {t('This file is missing.')}
          </Text>
        ) : isPicture(file) ? (
          <Image
            src={file.imagePath ?? file.data}
            alt={file.name}
            objectFit="contain"
            onLoad={(size) => {
              if (size.width > 0 && size.height > 0) setShape([size.width, size.height]);
            }}
            style={{
              layout: { width: px(width), height: px((width * high) / wide) },
              corners: corners(8, 'round'),
            }}
          />
        ) : (
          <FileCard file={file} {...(onOpen ? { onOpen } : {})} />
        )}
      </Box>
      {file && (
        <ActionMenu
          aria-label={file.name}
          items={[
            ...(onOpen ? [{ label: t('Open'), onSelect: onOpen }] : []),
            ...(isPicture(file) && !readOnly
              ? [
                  {
                    label: t('Small Picture'),
                    checked: block.small,
                    onSelect: () => onSmall(!block.small),
                  },
                  'separator' as const,
                ]
              : []),
            { label: t('Save As…'), onSelect: onSave },
            ...(readOnly ? [] : [{ label: t('Delete'), destructive: true, onSelect: onRemove }]),
          ]}
        />
      )}
    </Box>
  );
}
