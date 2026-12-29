/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type ColorValue } from '@kgx/ir';
import type { HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { Box, ContextMenu, KgxIcon, Pressable, Text } from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { PullContext } from '../../reminders/view/parts.js';
import { SIGNS, type Source } from '../icons.js';
import { firstNameOf, shownName } from '../library/people.js';
import { files, isVip } from '../library/query.js';
import type { MailLibrary } from '../library/types.js';
import { peopleOf, placeOf, timeOf, type Row as MailRow } from '../library/view.js';
import { messageMenu } from '../menus.js';
import { CATEGORY_COLORS, FLAG_COLORS } from '../names.js';
import type { MailSession } from '../session.js';
import { Face, shortTime } from './parts.js';

interface Swipe {
  readonly label: string;
  readonly icon: Source;
  readonly color: ColorValue;
  readonly act: () => void;
}
const WIDE = 62;
/** After this long without a move of the fingers, the row goes to where it stays. */
const REST = 140;
/** Two presses this near to each other are one that opens. */
const TWICE = 420;

/** Two fingers, or one on a screen, pull a row aside and show what can be done with it. */
function useSwipe(left: number, right: number) {
  const [offset, setOffset] = React.useState(0);
  const at = React.useRef(0);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  const from = React.useRef<{ x: number; y: number; start: number } | null>(null);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const put = (next: number): void => {
    at.current = Math.max(-right * WIDE, Math.min(left * WIDE, next));
    setOffset(at.current);
  };
  const settle = (): void => {
    const side = at.current < -WIDE * 0.6 ? -right : at.current > WIDE * 0.6 ? left : 0;
    put(side * WIDE);
  };
  return {
    offset,
    close: () => put(0),
    wheel: (event: HostSurfaceWheelEvent) => {
      if (event.zooms || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.4) return;
      event.preventDefault();
      event.stopPropagation?.();
      put(at.current - event.deltaX);
      clearTimeout(timer.current);
      timer.current = setTimeout(settle, REST);
    },
    down: ({ pointerType, clientX: x, clientY: y }: HostSurfacePointerEvent) => {
      from.current = pointerType === 'touch' ? { x, y, start: at.current } : null;
    },
    move: ({ clientX, clientY }: HostSurfacePointerEvent) => {
      const { current } = from;
      if (!current || Math.abs(clientX - current.x) < Math.abs(clientY - current.y)) return;
      put(current.start + clientX - current.x);
    },
    up: () => {
      if (from.current) settle();
      from.current = null;
    },
  };
}

function SwipeButton({ label, icon, color, act }: Swipe) {
  return (
    <Pressable
      ariaLabel={label}
      onActivate={act}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(3),
          width: px(WIDE),
          height: pct(100),
          flexShrink: 0,
        },
        material: new SolidMaterial(color),
      }}
    >
      <KgxIcon icon={icon} size={19} color={colorToken('accentForeground')} />
      <Text
        size={10}
        style={{ typography: { color: colorToken('accentForeground'), truncate: true } }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export const rowHeight = ({ listSize, lines }: MailLibrary['preferences']): number =>
  Math.round(20 + listSize * 1.34 * 2 + (listSize - 1) * 1.34 * lines);

/** A conversation in the list: who, when, about what, and its first words. */
export const MessageRow = React.memo(function MessageRow({
  session,
  library,
  row,
  now,
  on,
  here,
}: {
  readonly session: MailSession;
  readonly library: MailLibrary;
  readonly row: MailRow;
  readonly now: number;
  readonly on: boolean;
  /** The keyboard is in this window. */
  readonly here: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { take } = React.useContext(PullContext);
  const { head, messages, unread, flag, count } = row;
  const { listSize: size, lines, pictures, place, categories } = library.preferences;
  const people = peopleOf(library, row);
  const vip = people.some((who) => isVip(library, who));
  const names =
    people.length > 1
      ? people.map(firstNameOf).join(', ')
      : people[0]
        ? shownName(people[0])
        : t('No Recipients');
  const ids = messages.map(({ id }) => id);
  const loud = on && here;
  const ink = (token: Parameters<typeof colorToken>[0], alpha = 0.8): ColorValue =>
    loud ? colorToken('accentForeground', token === 'textPrimary' ? 1 : alpha) : colorToken(token);
  const attached = messages.some((one) => files(one).length > 0);
  const when = head.due ?? head.remind ?? timeOf(head);
  const gathered = placeOf(place);
  const smart = gathered.kind === 'gathered' && gathered.name === 'inbox' && categories;
  const swipe = useSwipe(1, 3);
  const { offset, close } = swipe;
  const does = (act: () => void) => () => {
    close();
    act();
  };
  const role = session.role(head);
  const pressed = React.useRef(0);
  const label = [
    unread ? t('Unread') : '',
    names,
    head.subject || t('No Subject'),
    shortTime(when, now, t, system),
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <ContextMenu
      aria-label={head.subject || t('No Subject')}
      items={localizeMenu(messageMenu(session, on ? session.picked() : messages), localize)}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <Box
        role="option"
        ariaLabel={label}
        ariaSelected={on}
        dataKind="mail-row"
        onWheelEvent={swipe.wheel}
        onPointerDownEvent={(event) => {
          swipe.down(event);
          if (event.button !== 0 || event.fromControl) return;
          const at = Date.now();
          const again = at - pressed.current < TWICE;
          pressed.current = again ? 0 : at;
          if (again && role === 'drafts')
            return void (head.due === null
              ? session.desk.edit(head.id)
              : session.post.hold(head.id));
          const { chosen } = session.view.state();
          if (event.metaKey || event.ctrlKey) session.choose(row.id, 'more');
          else if (event.shiftKey) session.choose(row.id, 'to');
          else if (!chosen.includes(row.id) || chosen.length === 1) session.choose(row.id);
          if (event.pointerType !== 'touch')
            take(
              session.picked(session.view.state().chosen).map(({ id }) => id),
              event,
            );
        }}
        onPointerMoveEvent={swipe.move}
        onPointerUpEvent={swipe.up}
        onPointerCancel={swipe.up}
        style={{
          selectNone: true,
          layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
          corners: corners(10, 'superellipse', 1.4),
          material: new SolidMaterial(
            on ? colorToken(here ? 'accent' : 'selectionHighlight') : colorToken('textPrimary', 0),
          ),
        }}
      >
        {offset > 0 && (
          <Box
            style={{
              layout: { position: 'absolute', inset: { left: px(0), top: px(0), bottom: px(0) } },
            }}
          >
            <SwipeButton
              label={t(unread ? 'Read' : 'Unread')}
              icon={unread ? SIGNS.read : SIGNS.every}
              color={colorToken('hueBlue')}
              act={does(() => session.mark(ids, unread))}
            />
          </Box>
        )}
        {offset < 0 && (
          <Box
            style={{
              layout: {
                position: 'absolute',
                display: 'flex',
                direction: 'row',
                inset: { right: px(0), top: px(0), bottom: px(0) },
              },
            }}
          >
            <SwipeButton
              label={t('Remind Me')}
              icon={SIGNS.bell}
              color={colorToken('hueBlue')}
              act={does(() => session.set({ dialog: { kind: 'remind', ids } }))}
            />
            <SwipeButton
              label={t('Archive')}
              icon={SIGNS.archive}
              color={colorToken('hueViolet')}
              act={does(() => session.move(ids, 'archive'))}
            />
            <SwipeButton
              label={t('Trash')}
              icon={SIGNS.trash}
              color={colorToken('hueRed')}
              act={does(() => session.trash(ids))}
            />
          </Box>
        )}
        <Box
          style={{
            layout: {
              position: 'absolute',
              display: 'flex',
              direction: 'row',
              gap: px(9),
              inset: { left: px(offset), top: px(0), bottom: px(0) },
              width: pct(100),
              padding: insets(9, 12, 9, 6),
            },
          }}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                alignItems: 'center',
                gap: px(5),
                width: px(13),
                flexShrink: 0,
                padding: insets(size * 0.36, 0, 0, 0),
              },
            }}
          >
            <Box
              style={{
                layout: { width: px(9), height: px(9), flexShrink: 0 },
                corners: corners(5, 'round'),
                material: new SolidMaterial(
                  unread
                    ? loud
                      ? colorToken('accentForeground')
                      : colorToken('accent')
                    : colorToken('accent', 0),
                ),
              }}
            />
            {vip && <KgxIcon icon={SIGNS.starred} size={12} color={ink('hueYellow', 1)} />}
            {head.answered ? (
              <KgxIcon icon={SIGNS.answer} size={13} color={ink('textMuted')} />
            ) : (
              head.forwarded && <KgxIcon icon={SIGNS.forward} size={13} color={ink('textMuted')} />
            )}
          </Box>
          {pictures && people[0] && <Face who={people[0]} />}
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                flexGrow: 1,
                width: px(0),
                minWidth: px(0),
              },
            }}
          >
            <Line>
              <Text
                size={size}
                weight={unread ? 700 : 600}
                style={{
                  layout: { flexGrow: 1, minWidth: px(0), width: px(0) },
                  typography: { truncate: true, color: ink('textPrimary'), lineHeight: 1.34 },
                }}
              >
                {names}
              </Text>
              {attached && <KgxIcon icon={SIGNS.clip} size={13} color={ink('textMuted')} />}
              {(head.due !== null || head.remind !== null || head.reminded !== null) && (
                <KgxIcon
                  icon={head.due === null ? SIGNS.bell : SIGNS.later}
                  size={13}
                  color={ink('hueOrange', 1)}
                />
              )}
              <Text
                size={size - 2}
                style={{ typography: { color: ink('textMuted'), tabularNums: true } }}
              >
                {shortTime(when, now, t, system)}
              </Text>
            </Line>
            <Line>
              {smart && library.preferences.category === 'all' && (
                <Box
                  style={{
                    layout: { width: px(7), height: px(7), flexShrink: 0 },
                    corners: corners(4, 'round'),
                    material: new SolidMaterial(colorToken(CATEGORY_COLORS[head.category])),
                  }}
                />
              )}
              <Text
                size={size - 0.5}
                weight={unread ? 600 : 400}
                style={{
                  layout: { flexGrow: 1, minWidth: px(0), width: px(0) },
                  typography: { truncate: true, color: ink('textPrimary'), lineHeight: 1.34 },
                }}
              >
                {head.subject || t('No Subject')}
              </Text>
              {flag && (
                <KgxIcon
                  icon={SIGNS.flagged}
                  size={13}
                  color={loud ? ink('textPrimary') : colorToken(FLAG_COLORS[flag])}
                />
              )}
              {count > 1 && (
                <Box
                  style={{
                    layout: { padding: insets(0, 6), flexShrink: 0 },
                    corners: corners(7, 'round'),
                    material: new SolidMaterial(
                      loud ? colorToken('accentForeground', 0.22) : colorToken('textPrimary', 0.09),
                    ),
                  }}
                >
                  <Text
                    size={size - 2.5}
                    weight={600}
                    style={{ typography: { color: ink('textSecondary'), tabularNums: true } }}
                  >
                    {String(count)}
                  </Text>
                </Box>
              )}
            </Line>
            {lines > 0 && (
              <Text
                size={size - 1}
                style={{
                  layout: { width: pct(100) },
                  typography: { maxLines: lines, lineHeight: 1.34, color: ink('textSecondary') },
                }}
              >
                {head.excerpt || t('This message has no content.')}
              </Text>
            )}
          </Box>
        </Box>
      </Box>
    </ContextMenu>
  );
});

const Line = ({ children }: { readonly children: React.ReactNode }) => (
  <Box
    style={{
      layout: {
        display: 'flex',
        direction: 'row',
        alignItems: 'center',
        gap: px(5),
        width: pct(100),
      },
    }}
  >
    {children}
  </Box>
);
