/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Button,
  Input,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Spinner,
  Stack,
  Text,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../locale/system.js';
import { HEADER } from '../tools.js';
import { MessageBubble, StatusKitSilencedBanner, TypingIndicator } from './bubble.js';
import { MessagesComposer } from './composer.js';
import type { MessagesSession } from './session.js';
import { ParticipantAvatar } from './sidebar.js';
import type { MessagesState } from './types.js';

export function MessagesThread({
  session,
  state,
}: {
  readonly session: MessagesSession;
  readonly state: MessagesState;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const activeConv = state.conversations.find((c) => c.id === state.selectedChatId);
  const connectedTransports = state.transports.filter((tr) => tr.connected);

  if (!state.composing && !activeConv) {
    return (
      <Stack
        gapPx={12}
        align="center"
        justify="center"
        style={{
          layout: { flexGrow: 1, height: pct(100), padding: insets(32) },
          material: new SolidMaterial(colorToken('surface')),
        }}
      >
        <Box
          style={{
            layout: {
              width: px(56),
              height: px(56),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            corners: corners(16, 'superellipse', 1.4),
            material: new SolidMaterial(colorToken('success', 0.16)),
          }}
        >
          <KgxIcon name="message-circle" size={28} color={colorToken('success')} />
        </Box>
        <Text size={17} weight={700}>
          {t('Messages')}
        </Text>
        <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
          {connectedTransports.length === 0 ? t('msgSetupPrompt') : t('msgSelectChat')}
        </Text>
        <Row gapPx={8}>
          <Button variant="primary" onClick={() => session.setAccountsOpen(true)}>
            {t('msgAccounts')}
          </Button>
          {connectedTransports.length > 0 && (
            <Button onClick={() => session.startCompose()}>{t('msgNewMessage')}</Button>
          )}
        </Row>
      </Stack>
    );
  }

  const serviceLabel =
    activeConv?.service === 'sms' ? 'SMS' : activeConv?.service === 'matrix' ? 'Matrix' : 'Message';
  const byId = new Map(state.messages.map((m) => [m.id, m]));

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          flexGrow: 1,
          minWidth: px(0),
          height: pct(100),
          display: 'flex',
          direction: 'column',
        },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Row
        justify="between"
        align="center"
        gapPx={10}
        style={{
          layout: { height: px(HEADER), flexShrink: 0, padding: insets(0, 16) },
          border: {
            width: 0,
            style: 'solid',
            color: colorToken('borderSubtle'),
            sides: { bottom: { width: 1, color: colorToken('borderSubtle') } },
          },
        }}
      >
        {state.composing ? (
          <Row gapPx={8} align="center" style={{ layout: { flexGrow: 1 } }}>
            <Text size={13} tone="secondary">
              {t('msgTo')}
            </Text>
            <Input
              autoFocus
              fullWidth
              aria-label={t('msgToPlaceholder')}
              placeholder={t('msgToPlaceholder')}
              value={state.composeTo}
              onChange={(v) => session.setComposeTo(v)}
              style={{ layout: { flexGrow: 1 } }}
            />
            {state.transports.length > 1 && (
              <Row gapPx={4}>
                {state.transports.map((tr) => (
                  <Pressable
                    key={tr.id}
                    ariaLabel={tr.label}
                    ariaPressed={state.composeTransportId === tr.id}
                    onActivate={() => session.setComposeTransport(tr.id)}
                    style={{
                      layout: { padding: insets(4, 9) },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(
                        state.composeTransportId === tr.id
                          ? colorToken(tr.badgeTone, 0.25)
                          : colorToken('textPrimary', 0.06),
                      ),
                    }}
                  >
                    <Text size={11} weight={600}>
                      {tr.label}
                    </Text>
                  </Pressable>
                ))}
              </Row>
            )}
          </Row>
        ) : (
          activeConv && (
            <>
              <Row gapPx={10} align="center" style={{ layout: { minWidth: px(0) } }}>
                <ParticipantAvatar
                  participant={
                    activeConv.participants[0] ?? {
                      handle: activeConv.id,
                      displayName: activeConv.title,
                      initials: activeConv.title.slice(0, 2).toUpperCase(),
                      avatarTone: 'info',
                    }
                  }
                  size={30}
                />
                <Stack gapPx={0} style={{ layout: { minWidth: px(0) } }}>
                  <Text size={14} weight={600} style={{ typography: { truncate: true } }}>
                    {activeConv.title}
                  </Text>
                  <Text size={11} tone="secondary">
                    {serviceLabel}
                  </Text>
                </Stack>
              </Row>
              <Row gapPx={6} align="center">
                <Pressable
                  ariaLabel="Audio Call"
                  onActivate={() => void session.startCall(false)}
                  style={{
                    layout: {
                      width: px(28),
                      height: px(28),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(14, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.06)),
                  }}
                >
                  <KgxIcon name="phone" size={14} color={colorToken('textPrimary')} />
                </Pressable>
                <Pressable
                  ariaLabel="Video Call"
                  onActivate={() => void session.startCall(true)}
                  style={{
                    layout: {
                      width: px(28),
                      height: px(28),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(14, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.06)),
                  }}
                >
                  <KgxIcon name="video" size={14} color={colorToken('textPrimary')} />
                </Pressable>
                <ActionMenu
                  aria-label={t('msgDetails')}
                  items={[
                    {
                      label: activeConv.pinned ? t('msgUnpin') : t('msgPin'),
                      onSelect: () => session.togglePin(activeConv.id),
                    },
                    {
                      label: activeConv.muted ? t('msgUnmute') : t('msgMute'),
                      onSelect: () => session.toggleMute(activeConv.id),
                    },
                  ]}
                />
              </Row>
            </>
          )
        )}
      </Row>

      {state.error && (
        <Box role="alert" style={{ layout: { padding: insets(6, 16) } }}>
          <Text size={12} tone="critical">
            {state.error}
          </Text>
        </Box>
      )}

      <ScrollView
        ariaLabel={activeConv?.title ?? t('msgNewMessage')}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Stack gapPx={4} style={{ layout: { padding: insets(16, 18) } }}>
          {state.loadingMessages && (
            <Row justify="center" style={{ layout: { padding: insets(16) } }}>
              <Spinner size="sm" />
            </Row>
          )}
          {!state.composing &&
            state.messages.map((msg, idx) => {
              const prev = state.messages[idx - 1];
              const showTime = !prev || msg.sentAt - prev.sentAt > 20 * 60_000;
              return (
                <React.Fragment key={msg.id}>
                  {showTime && (
                    <Row justify="center" style={{ layout: { padding: insets(8, 0, 4, 0) } }}>
                      <Text size={11} tone="muted">
                        {formatMoment(locale, msg.sentAt, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                    </Row>
                  )}
                  <MessageBubble
                    message={msg}
                    replyMessage={msg.replyToId ? byId.get(msg.replyToId) : undefined}
                    isGroup={Boolean(activeConv?.isGroup)}
                    showMeta={idx === state.messages.length - 1}
                    onTapback={(kind, emoji) => void session.toggleTapback(msg.id, kind, emoji)}
                    onReply={() => session.setReplyingTo(msg)}
                    onEdit={() => session.setEditingMessage(msg)}
                    onUnsend={() => void session.unsendMessage(msg.id)}
                    {...(session.host.saveFile
                      ? { onSaveAttachment: (att) => void session.host.saveFile?.(att) }
                      : {})}
                  />
                </React.Fragment>
              );
            })}
          {!state.composing && activeConv?.typing && <TypingIndicator name={activeConv.title} />}
          {!state.composing && activeConv?.contactSilenced && (
            <StatusKitSilencedBanner contactName={activeConv.title} />
          )}
        </Stack>
      </ScrollView>

      <MessagesComposer session={session} state={state} serviceLabel={serviceLabel} />
    </Box>
  );
}
