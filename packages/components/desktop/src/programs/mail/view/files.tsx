/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  ContextMenu,
  formatFileSize,
  Image,
  KgxIcon,
  Pressable,
  Text,
  useUiLanguage,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { SIGNS } from '../icons.js';
import { files } from '../library/query.js';
import type { Message } from '../library/types.js';
import type { MailSession } from '../session.js';

/** The files of a message. Space or two presses look into one. */
export function Attachments({
  session,
  message,
  pictures,
}: {
  readonly session: MailSession;
  readonly message: Message;
  readonly pictures: Readonly<Record<string, string>>;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const language = useUiLanguage();
  const all = files(message);
  if (all.length === 0) return null;
  const size = all.reduce((sum, file) => sum + file.size, 0);
  const look = (file: string): void => session.set({ look: { message: message.id, file } });
  return (
    <Box
      role="group"
      ariaLabel={t('Attachments')}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(8),
          width: pct(100),
          padding: insets(16, 0, 0, 0),
        },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
          },
        }}
      >
        <KgxIcon icon={SIGNS.clip} size={15} color={colorToken('textMuted')} />
        <Text size={12} tone="muted">
          {`${t('{count} attachments', { count: all.length })} · ${formatFileSize(size, language)}`}
        </Text>
        <Pressable
          onActivate={() => void session.save(message)}
          style={{ layout: { padding: insets(2, 4) } }}
        >
          <Text size={12} weight={600} style={{ typography: { color: colorToken('accent') } }}>
            {t('Save All')}
          </Text>
        </Pressable>
      </Box>
      <Box
        style={{
          layout: { display: 'flex', direction: 'row', wrap: 'wrap', gap: px(10), width: pct(100) },
        }}
      >
        {all.map((file) => {
          const picture = pictures[file.id];
          return (
            <ContextMenu
              key={file.id}
              aria-label={file.name}
              items={localizeMenu(
                [
                  { label: 'Quick Look', onSelect: () => look(file.id) },
                  { label: 'Save As…', onSelect: () => void session.save(message, [file.id]) },
                ],
                localize,
              )}
            >
              <Pressable
                ariaLabel={`${file.name}, ${formatFileSize(file.size, language)}`}
                title={file.name}
                onActivate={() => look(file.id)}
                onKeyDown={(event) => {
                  if (event.key !== ' ') return;
                  event.preventDefault();
                  event.stopPropagation();
                  look(file.id);
                }}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'center',
                    gap: px(5),
                    width: px(132),
                    padding: insets(8),
                  },
                  corners: corners(12, 'superellipse', 1.4),
                  material: new SolidMaterial(colorToken('textPrimary', 0.05)),
                  states: {
                    hover: { material: new SolidMaterial(colorToken('textPrimary', 0.1)) },
                  },
                }}
              >
                <Box
                  style={{
                    layout: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: pct(100),
                      height: px(72),
                      overflow: 'hidden',
                    },
                    corners: corners(8, 'round'),
                  }}
                >
                  {picture ? (
                    <Image
                      src={picture}
                      alt=""
                      objectFit="cover"
                      style={{ layout: { width: pct(100), height: px(72) } }}
                    />
                  ) : (
                    <FileSign name={file.name} />
                  )}
                </Box>
                <Text
                  size={12}
                  style={{
                    layout: { width: pct(100) },
                    typography: { truncate: true, align: 'center' },
                  }}
                >
                  {file.name}
                </Text>
                <Text size={11} tone="muted">
                  {formatFileSize(file.size, language)}
                </Text>
              </Pressable>
            </ContextMenu>
          );
        })}
      </Box>
    </Box>
  );
}

const KIND_COLORS: Readonly<Record<string, Parameters<typeof colorToken>[0]>> = {
  pdf: 'hueRed',
  csv: 'hueGreen',
  xlsx: 'hueGreen',
  zip: 'hueYellow',
  docx: 'hueBlue',
  txt: 'textSecondary',
};
/** A sheet that says what kind of file it is. */
export function FileSign({
  name,
  size = 52,
}: {
  readonly name: string;
  readonly size?: number;
}): React.ReactElement {
  const kind = /\.([a-z\d]{1,5})$/i.exec(name)?.[1]?.toLowerCase() ?? '';
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'end',
          direction: 'column',
          width: px(size * 0.78),
          height: px(size),
          flexShrink: 0,
          padding: insets(0, 0, size * 0.14, 0),
        },
        corners: corners(size * 0.12, 'round'),
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: { width: 1, style: 'solid', color: colorToken('border') },
      }}
    >
      <Text
        size={size * 0.2}
        weight={700}
        style={{ typography: { color: colorToken(KIND_COLORS[kind] ?? 'textSecondary') } }}
      >
        {kind.toUpperCase()}
      </Text>
    </Box>
  );
}
