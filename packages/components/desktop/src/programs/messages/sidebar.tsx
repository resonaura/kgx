/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Image,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Stack,
  Text,
  WindowControls,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../locale/system.js';
import { useWindowMaterial } from '../../view/material.js';
import type { ProgramWindow } from '../host.js';
import { HEADER, Tool, Tools } from '../tools.js';
import type { MessagesSession } from './session.js';
import type { ChatConversation, ChatParticipant, MessagesState, MessageTransportKind } from './types.js';

export const MESSAGES_SIDEBAR_WIDTH = 300;

export function serviceColor(service: MessageTransportKind): ReturnType<typeof colorToken> {
  if (service === 'imessage') return colorToken('info');
  if (service === 'sms') return colorToken('success');
  return colorToken('accent');
}

export function ParticipantAvatar({
  participant,
  size = 40,
}: {
  readonly participant: ChatParticipant;
  readonly size?: number;
}): React.ReactElement {
  const [loaded, setLoaded] = React.useState(false);
  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          width: px(size),
          height: px(size),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
        },
        corners: corners(size / 2, 'round'),
        material: new SolidMaterial(colorToken(participant.avatarTone, 0.85)),
        border: { width: 1, style: 'solid', color: colorToken('accentForeground', 0.2) },
      }}
    >
      {(!participant.avatarUrl || !loaded) && (
        <Text
          size={Math.round(size * 0.36)}
          weight={700}
          style={{ typography: { color: colorToken('accentForeground') } }}
        >
          {participant.initials}
        </Text>
      )}
      {participant.avatarUrl && (
        <Image
          src={participant.avatarUrl}
          alt={participant.displayName}
          objectFit="cover"
          onLoad={(d) => d.width > 0 && setLoaded(true)}
          style={{
            layout: { position: 'absolute', inset: { top: px(0), left: px(0) }, width: px(size), height: px(size) },
            corners: corners(size / 2, 'round'),
            opacity: loaded ? 1 : 0,
          }}
        />
      )}
    </Box>
  );
}

export function MessagesSidebar({
  window,
  session,
  state,
}: {
  readonly window: ProgramWindow;
  readonly session: MessagesSession;
  readonly state: MessagesState;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const material = useWindowMaterial('vibrancy');
  const query = state.search.trim().toLowerCase();
  const visible = state.conversations.filter((c) => {
    if (state.filter !== 'all' && c.service !== state.filter) return false;
    if (!query) return true;
    return (
      c.title.toLowerCase().includes(query) ||
      (c.lastMessage ?? '').toLowerCase().includes(query)
    );
  });
  const pinned = visible.filter((c) => c.pinned).slice(0, 6);
  const regular = visible.filter((c) => !c.pinned);
  const availableServices = [...new Set(state.conversations.map((c) => c.service))];

  const timeLabel = (at: number): string => {
    const diff = Date.now() - at;
    if (diff < 24 * 3_600_000) return formatMoment(locale, at, { hour: 'numeric', minute: '2-digit' });
    return formatMoment(locale, at, { month: 'short', day: 'numeric' });
  };

  const renderRow = (conv: ChatConversation) => {
    const selected = !state.composing && state.selectedChatId === conv.id;
    const first = conv.participants[0] ?? {
      handle: conv.id,
      displayName: conv.title,
      initials: conv.title.slice(0, 2).toUpperCase(),
      avatarTone: 'info' as const,
    };
    return (
      <Pressable
        key={conv.id}
        ariaLabel={conv.title}
        ariaPressed={selected}
        onActivate={() => void session.selectChat(conv.id)}
        style={{
          layout: { width: pct(100), padding: insets(9, 10), flexShrink: 0 },
          corners: corners(12, 'superellipse', 1.4),
          material: selected ? new SolidMaterial(colorToken('accent', 0.24)) : undefined,
          states: selected
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        <Row gapPx={10} align="center" style={{ layout: { width: pct(100) } }}>
          <Box style={{ layout: { position: 'relative', flexShrink: 0 } }}>
            <ParticipantAvatar participant={first} size={40} />
            <Box
              ariaHidden
              style={{
                layout: {
                  position: 'absolute',
                  inset: { right: px(-1), bottom: px(-1) },
                  width: px(11),
                  height: px(11),
                },
                corners: corners(6, 'round'),
                material: new SolidMaterial(serviceColor(conv.service)),
                border: { width: 1.5, style: 'solid', color: colorToken('surface') },
              }}
            />
          </Box>
          <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Row justify="between" align="center" gapPx={6}>
              <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                {conv.title}
              </Text>
              <Text size={11} tone="muted" style={{ layout: { flexShrink: 0 } }}>
                {timeLabel(conv.lastAt)}
              </Text>
            </Row>
            <Row justify="between" align="center" gapPx={6}>
              <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
                {conv.lastMessage || t('msgNoMessages')}
              </Text>
              <Row gapPx={4} align="center" style={{ layout: { flexShrink: 0 } }}>
                {conv.muted && <KgxIcon name="bell-off" size={11} color={colorToken('textMuted')} />}
                {conv.unreadCount > 0 && (
                  <Box
                    style={{
                      layout: { width: px(8), height: px(8) },
                      corners: corners(4, 'round'),
                      material: new SolidMaterial(serviceColor(conv.service)),
                    }}
                  />
                )}
              </Row>
            </Row>
          </Stack>
        </Row>
      </Pressable>
    );
  };

  return (
    <Box
      dataKind="messages-sidebar"
      style={{
        layout: {
          width: px(MESSAGES_SIDEBAR_WIDTH),
          flexShrink: 0,
          height: pct(100),
          display: 'flex',
          direction: 'column',
        },
        material,
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { right: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      <Row
        justify="between"
        align="center"
        style={{ layout: { height: px(HEADER), flexShrink: 0, padding: insets(0, 12) } }}
      >
        {window.controls ? <WindowControls {...window.controls} /> : <Box />}
        <Tools>
          <Tool
            label={t('msgAccounts')}
            icon="settings"
            action={() => session.setAccountsOpen(true)}
          />
          <Tool
            label={t('msgNewMessage')}
            icon="compose"
            action={() => session.startCompose()}
          />
        </Tools>
      </Row>
      <Box style={{ layout: { padding: insets(0, 12, 8, 12), flexShrink: 0 } }}>
        <SearchField
          aria-label={t('Search')}
          placeholder={t('Search')}
          value={state.search}
          onChange={(v) => session.setSearch(v)}
        />
      </Box>
      {availableServices.length > 1 && (
        <Row gapPx={6} style={{ layout: { padding: insets(0, 12, 8, 12), flexShrink: 0 } }}>
          {(['all', ...availableServices] as const).map((svc) => {
            const active = state.filter === svc;
            return (
              <Pressable
                key={svc}
                ariaLabel={svc}
                ariaPressed={active}
                onActivate={() => session.setFilter(svc)}
                style={{
                  layout: { padding: insets(4, 10) },
                  corners: corners(10, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('accent', 0.22) : colorToken('textPrimary', 0.06),
                  ),
                }}
              >
                <Text size={11} weight={active ? 600 : 500} tone={active ? 'accent' : 'secondary'}>
                  {svc === 'all'
                    ? t('msgFilterAll')
                    : svc === 'imessage'
                      ? 'iMessage'
                      : svc === 'sms'
                        ? 'SMS'
                        : svc === 'matrix'
                          ? 'Matrix'
                          : svc}
                </Text>
              </Pressable>
            );
          })}
        </Row>
      )}
      <ScrollView ariaLabel={t('Messages')} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
        <Stack gapPx={4} style={{ layout: { padding: insets(4, 8, 12, 8) } }}>
          {pinned.length > 0 && (
            <Row
              gapPx={10}
              justify="center"
              style={{
                layout: {
                  width: pct(100),
                  padding: insets(6, 4, 12, 4),
                  wrap: 'wrap',
                },
              }}
            >
              {pinned.map((conv) => {
                const selected = !state.composing && state.selectedChatId === conv.id;
                const first = conv.participants[0] ?? {
                  handle: conv.id,
                  displayName: conv.title,
                  initials: conv.title.slice(0, 2).toUpperCase(),
                  avatarTone: 'info' as const,
                };
                return (
                  <Pressable
                    key={conv.id}
                    ariaLabel={conv.title}
                    onActivate={() => void session.selectChat(conv.id)}
                    style={{
                      layout: { width: px(82), padding: insets(6, 4) },
                      corners: corners(12, 'superellipse', 1.4),
                      material: selected ? new SolidMaterial(colorToken('accent', 0.2)) : undefined,
                    }}
                  >
                    <Stack gapPx={4} align="center">
                      <ParticipantAvatar participant={first} size={52} />
                      <Text
                        size={11}
                        weight={500}
                        tone={selected ? 'primary' : 'secondary'}
                        style={{ typography: { truncate: true, align: 'center' } }}
                      >
                        {conv.title.split(' ')[0] ?? conv.title}
                      </Text>
                    </Stack>
                  </Pressable>
                );
              })}
            </Row>
          )}
          {regular.map(renderRow)}
          {visible.length === 0 && (
            <Stack gapPx={6} align="center" style={{ layout: { padding: insets(36, 16) } }}>
              <Text size={13} weight={600} tone="secondary">
                {t('msgNoConversations')}
              </Text>
              <Text size={11} tone="muted" style={{ typography: { align: 'center' } }}>
                {t('msgConnectHint')}
              </Text>
            </Stack>
          )}
        </Stack>
      </ScrollView>
    </Box>
  );
}
