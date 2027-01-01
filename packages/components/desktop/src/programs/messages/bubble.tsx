/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { ActionMenu, Box, Image, KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../locale/system.js';
import { serviceColor } from './sidebar.js';
import {
  TAPBACKS,
  type ChatMessage,
  type ChatReaction,
  type MessageAttachment,
  type TapbackKind,
} from './types.js';

const EXTRA_REACTIONS: readonly { readonly kind: TapbackKind; readonly glyph: string }[] = [
  { kind: 'like', glyph: '🔥' },
  { kind: 'love', glyph: '🎉' },
];

function groupReactions(reactions: readonly ChatReaction[]): readonly {
  readonly glyph: string;
  readonly count: number;
  readonly fromMe: boolean;
}[] {
  const map = new Map<string, { count: number; fromMe: boolean }>();
  for (const r of reactions) {
    const glyph = r.emoji || TAPBACKS.find((tb) => tb.kind === r.kind)?.glyph || '👍';
    const prev = map.get(glyph);
    map.set(glyph, {
      count: (prev?.count ?? 0) + 1,
      fromMe: Boolean(prev?.fromMe || r.fromMe),
    });
  }
  return [...map.entries()].map(([glyph, v]) => ({ glyph, count: v.count, fromMe: v.fromMe }));
}

export function TypingIndicator({ name }: { readonly name: string }): React.ReactElement {
  return (
    <Row gapPx={8} align="center" style={{ layout: { padding: insets(4, 2) } }}>
      <Box
        ariaLabel={`${name} is typing`}
        style={{
          layout: { padding: insets(8, 12) },
          corners: corners(16, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('textPrimary', 0.09)),
        }}
      >
        <Row gapPx={4} align="center">
          {[0.38, 0.62, 0.88].map((alpha, idx) => (
            <Box
              key={idx}
              style={{
                layout: { width: px(6), height: px(6) },
                corners: corners(3, 'round'),
                material: new SolidMaterial(colorToken('textSecondary', alpha)),
              }}
            />
          ))}
        </Row>
      </Box>
    </Row>
  );
}

export function StatusKitSilencedBanner({
  contactName,
}: {
  readonly contactName: string;
}): React.ReactElement {
  return (
    <Row justify="center" style={{ layout: { padding: insets(8, 12) } }}>
      <Row
        gapPx={6}
        align="center"
        style={{
          layout: { padding: insets(5, 12) },
          corners: corners(14, 'round'),
          material: new SolidMaterial(colorToken('hueViolet', 0.14)),
          border: { width: 1, style: 'solid', color: colorToken('hueViolet', 0.25) },
        }}
      >
        <KgxIcon name="moon" size={12} color={colorToken('hueViolet')} />
        <Text size={11.5} tone="secondary">
          {`${contactName} has Notifications Silenced`}
        </Text>
      </Row>
    </Row>
  );
}

export function MessageBubble({
  message,
  replyMessage,
  isGroup,
  showMeta,
  onTapback,
  onReply,
  onEdit,
  onUnsend,
  onSaveAttachment,
}: {
  readonly message: ChatMessage;
  readonly replyMessage?: ChatMessage;
  readonly isGroup: boolean;
  readonly showMeta: boolean;
  readonly onTapback: (kind: TapbackKind, emoji?: string) => void;
  readonly onReply: () => void;
  readonly onEdit: () => void;
  readonly onUnsend: () => void;
  readonly onSaveAttachment?: (att: MessageAttachment) => void;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const mine = message.fromMe;
  const unsent = Boolean(message.unsent);
  const bubbleBg = unsent
    ? colorToken('textPrimary', 0.05)
    : mine
      ? serviceColor(message.service)
      : colorToken('textPrimary', 0.09);
  const textColor = unsent
    ? colorToken('textMuted')
    : mine
      ? colorToken('accentForeground')
      : colorToken('textPrimary');

  const menuItems = [
    ...TAPBACKS.map(({ kind, glyph }) => ({
      label: glyph,
      onSelect: () => onTapback(kind),
    })),
    ...EXTRA_REACTIONS.map(({ kind, glyph }) => ({
      label: glyph,
      onSelect: () => onTapback(kind, glyph),
    })),
    { label: 'Reply', onSelect: onReply },
    ...(mine && !unsent
      ? [
          { label: 'Edit', onSelect: onEdit },
          { label: 'Unsend', onSelect: onUnsend },
        ]
      : []),
  ];

  const grouped = message.reactions?.length ? groupReactions(message.reactions) : [];

  return (
    <Stack
      gapPx={3}
      align={mine ? 'end' : 'start'}
      style={{ layout: { width: pct(100), padding: insets(2, 0) } }}
    >
      {!mine && isGroup && (
        <Text size={11} tone="muted" style={{ layout: { padding: insets(0, 10) } }}>
          {message.senderName}
        </Text>
      )}
      {replyMessage && (
        <Row
          gapPx={6}
          align="center"
          style={{
            layout: { maxWidth: pct(68), padding: insets(3, 9) },
            corners: corners(10, 'round'),
            material: new SolidMaterial(colorToken('textPrimary', 0.05)),
            border: {
              width: 0,
              style: 'solid',
              color: colorToken('accent'),
              sides: { left: { width: 2, color: colorToken('accent') } },
            },
          }}
        >
          <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
            {`${replyMessage.senderName}: ${replyMessage.unsent ? 'Message unsent' : replyMessage.text}`}
          </Text>
        </Row>
      )}
      <Row
        gapPx={6}
        align="center"
        justify={mine ? 'end' : 'start'}
        style={{ layout: { width: pct(100) } }}
      >
        {mine && !unsent && <ActionMenu aria-label={t('msgReact')} items={menuItems} />}
        <Box
          style={{
            layout: { maxWidth: pct(72), padding: insets(8, 13) },
            corners: corners(18, 'superellipse', 1.4),
            material: new SolidMaterial(bubbleBg),
            ...(unsent
              ? { border: { width: 1, style: 'solid', color: colorToken('borderSubtle') } }
              : {}),
          }}
        >
          <Stack gapPx={6}>
            {!unsent &&
              message.attachments?.map((att) =>
                att.mime.startsWith('image/') && (att.data || att.url) ? (
                  <Image
                    key={att.id}
                    src={att.data ?? att.url ?? ''}
                    alt={att.name}
                    objectFit="contain"
                    style={{
                      layout: { maxWidth: px(260), maxHeight: px(220) },
                      corners: corners(12, 'round'),
                    }}
                  />
                ) : (
                  <Pressable
                    key={att.id}
                    ariaLabel={att.name}
                    onActivate={() => onSaveAttachment?.(att)}
                    style={{
                      layout: { padding: insets(6, 10) },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(colorToken('surface', 0.2)),
                    }}
                  >
                    <Row gapPx={6} align="center">
                      <KgxIcon
                        name={att.mime.startsWith('audio/') ? 'mic' : 'file'}
                        size={14}
                        color={textColor}
                      />
                      <Text size={12} weight={500} style={{ typography: { color: textColor } }}>
                        {att.name}
                      </Text>
                    </Row>
                  </Pressable>
                ),
              )}
            {unsent ? (
              <Text size={12.5} tone="muted">
                {mine ? 'You unsent a message' : 'Message unsent'}
              </Text>
            ) : (
              message.text && (
                <Text size={14} style={{ typography: { color: textColor } }}>
                  {message.text}
                </Text>
              )
            )}
          </Stack>
        </Box>
        {!mine && !unsent && <ActionMenu aria-label={t('msgReact')} items={menuItems} />}
      </Row>
      {grouped.length > 0 && (
        <Row gapPx={4} style={{ layout: { padding: insets(0, 8) } }}>
          {grouped.map((g) => (
            <Box
              key={g.glyph}
              style={{
                layout: { padding: insets(2, 7) },
                corners: corners(10, 'round'),
                material: new SolidMaterial(
                  g.fromMe ? colorToken('accent', 0.18) : colorToken('surfaceElevated'),
                ),
                border: {
                  width: 1,
                  style: 'solid',
                  color: g.fromMe ? colorToken('accent', 0.45) : colorToken('borderSubtle'),
                },
              }}
            >
              <Text size={11}>{g.count > 1 ? `${g.glyph} ${g.count}` : g.glyph}</Text>
            </Box>
          ))}
        </Row>
      )}
      {(showMeta || message.editedAt) && mine && !unsent && (
        <Text size={10} tone="muted" style={{ layout: { padding: insets(0, 8) } }}>
          {[
            message.editedAt ? 'Edited' : null,
            showMeta
              ? message.status === 'read' && message.readAt
                ? `${t('msgRead')} ${formatMoment(locale, message.readAt, { hour: 'numeric', minute: '2-digit' })}`
                : message.status === 'delivered'
                  ? t('msgDelivered')
                  : message.status === 'sending'
                    ? t('msgSending')
                    : t('msgSent')
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      )}
    </Stack>
  );
}
