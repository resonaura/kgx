/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostMotionLayerHandle } from '@kgx/host';
import { colorToken, corners, insets, pct, px } from '@kgx/ir';
import {
  Box,
  createSpring,
  Glass,
  KgxIcon,
  Pressable,
  Row,
  Stack,
  Text,
  useKgxUi,
  VariableBlur,
} from '@kgx/ui';
import { AppIcon, type ShellIcon } from '../parts.js';
import { usePointerHandlers, useSwallow } from '../pointer.js';
import { NotificationActionsRow } from './quick-reply.js';

export interface NotificationAction {
  readonly id: string;
  readonly label: string;
}

export interface ShellNotification {
  readonly id: string;
  /** The program it came from; the Notification Center puts those of one together. */
  readonly appId: string;
  readonly appName: string;
  readonly icon?: ShellIcon;
  readonly title: string;
  readonly body?: string;
  /** When, as the shell writes it: "now", "5 min ago". */
  readonly time?: string;
  /** Stays until the person answers it, and a screen reader says it at once. */
  readonly critical?: boolean;
  /** Optional sender handle or name used by Focus allowed-contact filtering. */
  readonly sender?: string;
  /** Enables inline Quick Reply input directly inside the notification card. */
  readonly quickReply?: {
    readonly placeholder?: string;
    readonly submitLabel?: string;
  };
  readonly actions?: readonly NotificationAction[];
}

export interface NotificationHandlers {
  readonly onOpen: (id: string) => void;
  readonly onDismiss: (id: string) => void;
  readonly onAction: (id: string, action: string) => void;
  readonly onReply?: (id: string, text: string) => void;
}

export const NOTIFICATION_WIDTH = 344;

export interface NotificationCardProps extends NotificationHandlers {
  readonly notification: ShellNotification;
  /** After this time it goes, unless the pointer or the keyboard is on it. */
  readonly timeoutMs?: number;
  readonly onTimeout?: (id: string) => void;
}

/** Counts the time only while nobody is at the card. */
function useTimeout(ms: number | undefined, held: boolean, act: () => void): void {
  const live = React.useRef(act);
  const left = React.useRef(ms);
  React.useLayoutEffect(() => {
    live.current = act;
  });
  React.useEffect(() => {
    if (left.current === undefined || held) return undefined;
    const from = Date.now();
    const rest = left.current;
    const timer = setTimeout(() => live.current(), rest);
    return () => {
      clearTimeout(timer);
      left.current = Math.max(1000, rest - (Date.now() - from));
    };
  }, [held]);
}

/** One notification: press it to open, drag it aside or close it to be rid of it. */
export const NotificationCard = React.memo(function NotificationCard({
  notification,
  timeoutMs,
  onTimeout,
  onOpen,
  onDismiss,
  onAction,
  onReply,
}: NotificationCardProps): React.ReactElement {
  const { id, appName, icon, title, body, time, critical, quickReply, actions = [] } = notification;
  const still = useKgxUi().viewport.reducedMotion;
  const calm = React.useRef(still);
  const [near, setNear] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const [replyOpen, setReplyOpen] = React.useState(false);
  const layer = React.useRef<HostMotionLayerHandle | null>(null);
  const press = React.useRef<{ pointerId: number; x: number; moving: boolean } | null>(null);
  const { swallow, swallowed } = useSwallow(() => press.current?.moving === true);
  const [spring] = React.useState(() =>
    createSpring(
      0,
      380,
      36,
      (x) => layer.current?.set({ x, opacity: 1 - Math.min(0.7, Math.abs(x) / 300) }),
      () => calm.current,
    ),
  );
  React.useLayoutEffect(() => {
    calm.current = still;
  }, [still]);
  React.useEffect(() => () => spring.set(0, true), [spring]);
  useTimeout(critical ? undefined : timeoutMs, near || focused || replyOpen, () => onTimeout?.(id));

  const drop = (): void => {
    const held = press.current;
    press.current = null;
    if (!held?.moving) return;
    swallow();
    if (Math.abs(spring.value) > 90) onDismiss(id);
    else spring.set(0);
  };
  const handlers = usePointerHandlers({
    down: (event) => {
      if (event.button === 0)
        press.current = { pointerId: event.pointerId, x: event.clientX, moving: false };
    },
    move: (event) => {
      const held = press.current;
      if (!held || held.pointerId !== event.pointerId) return;
      const moved = event.clientX - held.x;
      if (!held.moving && Math.abs(moved) < 6) return;
      if (!held.moving) event.setPointerCapture();
      held.moving = true;
      // To the side of the screen it goes freely, away from it with resistance.
      spring.set(moved > 0 ? moved : moved / 4, true);
    },
    up: drop,
    cancel: () => {
      press.current = null;
      spring.set(0);
    },
  });

  return (
    <Box
      role={critical ? 'alert' : 'group'}
      ariaLabel={`${appName}: ${title}`}
      dataKind="notification"
      motionLayer={{ x: 0, opacity: 1 }}
      motionLayerRef={layer}
      onPointerEnter={() => setNear(true)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={() => setFocused(false)}
      {...handlers}
      onPointerLeave={() => setNear(false)}
      style={{ layout: { position: 'relative', width: px(NOTIFICATION_WIDTH), flexShrink: 0 } }}
    >
      <Glass
        paddingPx={0}
        radiusPx={20}
        style={{
          shadows: [{ offsetX: 0, offsetY: 4, blurRadius: 14, color: colorToken('shadow', 0.36) }],
        }}
      >
        <Pressable
          ariaLabel={[title, body, time].filter((part) => part !== undefined).join('. ')}
          onActivate={() => {
            if (!swallowed()) onOpen(id);
          }}
          style={{
            layout: {
              width: pct(100),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(10),
              padding: insets(11, 14, actions.length > 0 || quickReply ? 4 : 11, 12),
            },
            cursor: 'default',
            selectNone: true,
          }}
        >
          <AppIcon icon={icon} name={appName} size={40} />
          <Stack gapPx={1} align="stretch" style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Row gapPx={8} justify="between" align="center">
              <Text
                tone="primary"
                size={13}
                weight={600}
                style={{
                  layout: { minWidth: px(0) },
                  typography: { truncate: true, align: 'left' },
                }}
              >
                {title}
              </Text>
              {time !== undefined && (
                <Text tone="secondary" size={11} style={{ layout: { flexShrink: 0 } }}>
                  {time}
                </Text>
              )}
            </Row>
            {body !== undefined && (
              <Text
                tone="primary"
                size={13}
                style={{ typography: { maxLines: 4, align: 'left', lineHeight: 1.3 } }}
              >
                {body}
              </Text>
            )}
          </Stack>
        </Pressable>
        <NotificationActionsRow
          id={id}
          actions={actions}
          {...(quickReply ? { quickReply } : {})}
          replyOpen={replyOpen}
          onReplyOpenChange={setReplyOpen}
          onAction={onAction}
          {...(onReply ? { onReply } : {})}
        />
      </Glass>
      {(near || focused) && (
        <Box style={{ layout: { position: 'absolute', inset: { left: px(-6), top: px(-6) } } }}>
          <Dismiss label={`Dismiss ${title}`} onPress={() => onDismiss(id)} />
        </Box>
      )}
    </Box>
  );
});

function Dismiss({ label, onPress }: { readonly label: string; readonly onPress: () => void }) {
  return (
    <Glass paddingPx={0} radiusPx={10} style={{ corners: corners(10, 'round') }}>
      <Pressable
        ariaLabel={label}
        onActivate={onPress}
        style={{
          layout: {
            width: px(20),
            height: px(20),
            padding: insets(0),
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
          },
          cursor: 'default',
        }}
      >
        <KgxIcon name="close" size={11} strokeWidth={2.6} color={colorToken('textPrimary')} />
      </Pressable>
    </Glass>
  );
}

export interface NotificationBannersProps extends NotificationHandlers {
  readonly notifications: readonly ShellNotification[];
  readonly timeoutMs?: number;
  /** The banner has been there long enough; the Notification Center keeps it. */
  readonly onTimeout: (id: string) => void;
  readonly max?: number;
}

/** The latest notifications in the corner of the screen. */
export function NotificationBanners({
  notifications,
  timeoutMs = 5000,
  max = 3,
  ...handlers
}: NotificationBannersProps): React.ReactElement {
  const still = useKgxUi().viewport.reducedMotion;
  return (
    <Stack role="region" ariaLabel="New notifications" ariaLive="polite" gapPx={10}>
      {notifications.slice(0, max).map((notification) => (
        <Box
          key={notification.id}
          motion={{
            initial: still ? { opacity: 0 } : { opacity: 0, x: NOTIFICATION_WIDTH / 2 },
            animate: { opacity: 1, x: 0 },
            durationMs: 320,
            ease: [0.2, 0.9, 0.2, 1],
          }}
        >
          <NotificationCard notification={notification} timeoutMs={timeoutMs} {...handlers} />
        </Box>
      ))}
    </Stack>
  );
}

export interface NotificationCenterProps extends NotificationHandlers {
  /** Latest first. */
  readonly notifications: readonly ShellNotification[];
  readonly onClear: (appId: string) => void;
  /** Optional widget stack rendered in the Notification Center right sidebar. */
  readonly widgets?: React.ReactNode;
  /** Opens the Edit Widgets gallery directly from the Tahoe floating footer. */
  readonly onEditWidgets?: () => void;
  /** Closes the Notification Center panel. */
  readonly onClose?: () => void;
}

/**
 * macOS Tahoe floating Notification Center backed by `VariableBlur` feathered backdrop halo
 * (no outer rectangular frame), stacked Liquid Glass notification cards, widgets, and floating
 * Edit Widgets + Close footer.
 */
export function NotificationCenter({
  notifications,
  onClear,
  widgets,
  onEditWidgets,
  onClose,
  ...handlers
}: NotificationCenterProps): React.ReactElement {
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const groups = new Map<string, ShellNotification[]>();
  for (const notification of notifications) {
    const group = groups.get(notification.appId);
    if (group) group.push(notification);
    else groups.set(notification.appId, [notification]);
  }
  const hasFooter = onEditWidgets !== undefined || onClose !== undefined;
  return (
    <Box
      role="region"
      ariaLabel="Notification Center"
      dataKind="notification-center"
      style={{
        layout: {
          position: 'relative',
          width: px(NOTIFICATION_WIDTH + 16),
          padding: insets(6, 8, 8, 8),
        },
      }}
    >
      {/* Variable feathered halo blur starting outside the notification column (never covering Menu Bar) */}
      <VariableBlur
        maxRadius={22}
        spread={60}
        cornerRadius={86}
        bleed={{ left: 60, top: 6, right: 8, bottom: 60 }}
        scrimOpacity={dark ? 0.08 : 0.04}
        saturation={1.08}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(-60), top: px(-6), right: px(-8), bottom: px(-60) },
          },
        }}
      />
      <Stack
        gapPx={12}
        style={{
          layout: {
            position: 'relative',
            maxHeight: px(680),
            overflow: 'auto',
            padding: insets(2, 2, 6, 2),
          },
        }}
      >
        {groups.size === 0 && !widgets && (
          <Glass paddingPx={16} radiusPx={20}>
            <Text tone="secondary" size={13} style={{ typography: { align: 'center' } }}>
              No Notifications
            </Text>
          </Glass>
        )}
        {[...groups].map(([appId, group]) => (
          <Stack key={appId} role="group" ariaLabel={group[0]?.appName} gapPx={8}>
            <Row justify="between" style={{ layout: { padding: insets(0, 6) } }}>
              <Text tone="primary" size={14} weight={600}>
                {group[0]?.appName}
              </Text>
              <Dismiss label={`Clear ${group[0]?.appName ?? ''}`} onPress={() => onClear(appId)} />
            </Row>
            {group.map((notification, idx) => (
              <Box key={notification.id} style={{ layout: { position: 'relative' } }}>
                {idx === 0 && group.length > 1 && (
                  <Box
                    ariaHidden
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: { left: px(10), right: px(10), bottom: px(-6) },
                        height: px(14),
                      },
                    }}
                  >
                    <Glass
                      paddingPx={0}
                      radiusPx={14}
                      style={{ layout: { height: px(14) }, opacity: 0.72 }}
                    />
                  </Box>
                )}
                <NotificationCard notification={notification} {...handlers} />
              </Box>
            ))}
          </Stack>
        ))}
        {widgets}
        {hasFooter && (
          <Row
            gapPx={8}
            justify="center"
            align="center"
            style={{ layout: { padding: insets(6, 0, 2, 0), width: pct(100) } }}
          >
            {onEditWidgets && (
              <Glass
                paddingPx={0}
                radiusPx={15}
                style={{ layout: { position: 'relative' }, corners: corners(15, 'round') }}
              >
                <Pressable
                  ariaLabel="Edit Widgets"
                  onActivate={onEditWidgets}
                  style={{
                    layout: {
                      height: px(30),
                      padding: insets(0, 14),
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    cursor: 'pointer',
                  }}
                >
                  <Text size={12} weight={600} tone="primary">
                    Edit Widgets
                  </Text>
                </Pressable>
              </Glass>
            )}
            {onClose && (
              <Glass
                paddingPx={0}
                radiusPx={15}
                style={{ layout: { position: 'relative' }, corners: corners(15, 'round') }}
              >
                <Pressable
                  ariaLabel="Close Notification Center"
                  onActivate={onClose}
                  style={{
                    layout: {
                      width: px(30),
                      height: px(30),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    cursor: 'pointer',
                  }}
                >
                  <KgxIcon
                    name="close"
                    size={12}
                    strokeWidth={2.4}
                    color={colorToken('textPrimary')}
                  />
                </Pressable>
              </Glass>
            )}
          </Row>
        )}
      </Stack>
    </Box>
  );
}
