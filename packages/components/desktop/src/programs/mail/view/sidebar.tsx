/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type ColorValue,
} from '@kgx/ir';
import {
  Box,
  ContextMenu,
  KgxIcon,
  Pressable,
  ProgressBar,
  Row,
  ScrollView,
  Text,
  type MenuEntry,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { Drop } from '../../reminders/view/parts.js';
import { ROLE_SIGNS, SIGNS, type Source } from '../icons.js';
import { FLAGS, ROLES, type Mailbox } from '../library/types.js';
import { countIn, GATHERED, type Gathered } from '../library/view.js';
import { mailboxMenu } from '../menus.js';
import { FLAG_COLORS, FLAG_NAMES, GATHERED_NAMES, ROLE_NAMES } from '../names.js';
import type { MailSession } from '../session.js';
import { shortTime, SignButton, useLook, useMail } from './parts.js';
import { useSystemTimeLocale } from '../../../locale/system.js';

const GATHERED_SIGNS: Readonly<Record<Gathered, Source>> = {
  inbox: SIGNS.trays,
  vips: SIGNS.star,
  flagged: SIGNS.flag,
  drafts: SIGNS.draft,
  sent: SIGNS.sent,
  later: SIGNS.later,
  remind: SIGNS.bell,
  follow: SIGNS.follow,
};

interface LineProps {
  readonly name: string;
  readonly icon: Source;
  readonly color?: ColorValue;
  readonly count: number;
  readonly on: boolean;
  readonly deep?: number;
  readonly fold?: { readonly closed: boolean; readonly toggle: () => void } | undefined;
  readonly onPress: () => void;
  readonly menu?: readonly MenuEntry[];
}

function Line({ name, icon, color, count, on, deep = 0, fold, onPress, menu }: LineProps) {
  const t = useTranslation();
  const localize = useLocalize();
  const line = (
    <Box style={{ layout: { position: 'relative', width: pct(100) } }}>
      <Pressable
        ariaLabel={count > 0 ? `${name}, ${count}` : name}
        ariaSelected={on}
        onActivate={onPress}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
            height: px(28),
            padding: insets(0, 8, 0, 20 + deep * 14),
          },
          corners: corners(8, 'superellipse', 1.4),
          material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
          states: on
            ? {}
            : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
        }}
      >
        <KgxIcon icon={icon} size={17} color={color ?? colorToken('accent')} />
        <Text
          size={13}
          style={{
            layout: { flexGrow: 1, minWidth: px(0) },
            typography: { truncate: true, align: 'left' },
          }}
        >
          {name}
        </Text>
        {count > 0 && (
          <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
            {String(count)}
          </Text>
        )}
      </Pressable>
      {fold && (
        <Box
          style={{
            layout: { position: 'absolute', inset: { left: px(2 + deep * 14), top: px(5) } },
          }}
        >
          <SignButton
            size={18}
            label={t(fold.closed ? 'Expand' : 'Collapse')}
            icon={fold.closed ? CLOSED : OPEN}
            onPress={fold.toggle}
          />
        </Box>
      )}
    </Box>
  );
  if (!menu) return line;
  return (
    <ContextMenu
      aria-label={name}
      items={localizeMenu(menu, localize)}
      style={{ layout: { width: pct(100) } }}
    >
      {line}
    </ContextMenu>
  );
}
const arrow = (path: string): Source => ({
  body: `<path fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`,
  width: 24,
  height: 24,
});
const CLOSED = arrow('M9.5 6L15.5 12L9.5 18');
const OPEN = arrow('M6 9.5L12 15.5L18 9.5');

function Head({
  children,
  trailing,
}: {
  readonly children: string;
  readonly trailing?: React.ReactNode;
}) {
  return (
    <Row
      justify="between"
      align="center"
      style={{ layout: { height: px(26), padding: insets(6, 4, 0, 8) } }}
    >
      <Text size={11} weight={600} tone="muted">
        {children}
      </Text>
      {trailing}
    </Row>
  );
}

/** What the program works on, at the bottom. */
function Activity({ session, now }: { readonly session: MailSession; readonly now: number }) {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const { activity, fetched } = useLook(session);
  const last = activity.at(-1);
  const words = last
    ? phraseWords(last.said, t)
    : fetched === null
      ? ''
      : now - fetched < 60_000
        ? t('Updated just now')
        : t('Updated {time}', { time: shortTime(fetched, now, t, system) });
  return (
    <Box
      role="status"
      dataKind="mail-activity"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          gap: px(5),
          padding: insets(8, 14, 12, 14),
          flexShrink: 0,
        },
      }}
    >
      {last && (
        <ProgressBar
          aria-label={words}
          size="sm"
          {...(last.part === null ? { isIndeterminate: true } : { value: last.part * 100 })}
        />
      )}
      <Text size={11} tone="muted" style={{ typography: { truncate: true, align: 'center' } }}>
        {words}
      </Text>
    </Box>
  );
}

/** Places: those that gather, those that fill themselves, and the mailboxes of every account. */
export function MailSidebar({
  session,
  now,
}: {
  readonly session: MailSession;
  readonly now: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useMail(session);
  const { accounts, mailboxes, smart, vips, preferences } = library;
  const { place, folded } = preferences;
  const count = React.useMemo(() => {
    const known = new Map<string, number>();
    return (id: string): number => {
      const before = known.get(id);
      if (before !== undefined) return before;
      const counted = countIn(library, id, now);
      known.set(id, counted);
      return counted;
    };
  }, [library, now]);
  const foldOf = (key: string) => ({
    closed: folded.includes(key),
    toggle: () =>
      session.prefer({
        folded: folded.includes(key) ? folded.filter((one) => one !== key) : [...folded, key],
      }),
  });
  const line = (id: string, name: string, icon: Source, more: Partial<LineProps> = {}) => (
    <Line
      key={id}
      name={name}
      icon={icon}
      count={count(id)}
      on={place === id}
      onPress={() => session.go(id)}
      {...more}
    />
  );
  const gathered = (name: Gathered): React.ReactNode => {
    if (name === 'vips' && vips.length > 0)
      return (
        <React.Fragment key={name}>
          {line(name, t('VIPs'), SIGNS.star, { fold: foldOf('vips') })}
          {!folded.includes('vips') &&
            vips.map((vip) =>
              line(`vip:${vip.address}`, vip.name || vip.address, SIGNS.starred, { deep: 1 }),
            )}
        </React.Fragment>
      );
    if (name === 'flagged')
      return (
        <React.Fragment key={name}>
          {line(name, t('Flagged'), SIGNS.flag, { fold: foldOf('flagged') })}
          {!folded.includes('flagged') &&
            FLAGS.map((flag) =>
              line(`flag:${flag}`, t(FLAG_NAMES[flag]), SIGNS.flagged, {
                deep: 1,
                color: colorToken(FLAG_COLORS[flag]),
              }),
            )}
        </React.Fragment>
      );
    // What waits is there only while something waits, as the places of nobody else are.
    if (
      (name === 'later' || name === 'remind' || name === 'follow') &&
      count(name) === 0 &&
      place !== name
    )
      return null;
    return line(name, t(GATHERED_NAMES[name]), GATHERED_SIGNS[name]);
  };
  const box = (one: Mailbox, deep: number): React.ReactNode => {
    const inner = mailboxes.filter(({ parent }) => parent === one.id);
    const name = one.role ? t(ROLE_NAMES[one.role]) : localize(one.name);
    return (
      <React.Fragment key={one.id}>
        <Drop id={`box ${one.id}`} onDrop={(ids) => session.move(ids, one.id)}>
          {line(one.id, name, one.role ? ROLE_SIGNS[one.role] : SIGNS.folder, {
            deep,
            menu: mailboxMenu(session, one),
            ...(inner.length > 0 ? { fold: foldOf(one.id) } : {}),
          })}
        </Drop>
        {!folded.includes(one.id) && inner.map((other) => box(other, deep + 1))}
      </React.Fragment>
    );
  };
  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', height: pct(100), minHeight: px(0) },
      }}
    >
      <ScrollView
        ariaLabel={t('Mailboxes')}
        shadowSizePx={0}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              gap: px(1),
              padding: insets(2, 8, 12, 8),
            },
          }}
        >
          <Head>{t('Favourites')}</Head>
          {GATHERED.map(gathered)}
          <Head
            trailing={
              <SignButton
                size={20}
                label={t('New Smart Mailbox…')}
                icon={PLUS}
                onPress={() => session.set({ dialog: { kind: 'smart', mailbox: null } })}
              />
            }
          >
            {t('Smart Mailboxes')}
          </Head>
          {smart.map((one) =>
            line(`smart:${one.id}`, localize(one.name), SIGNS.smart, {
              menu: [
                {
                  label: 'Edit Smart Mailbox…',
                  onSelect: () => session.set({ dialog: { kind: 'smart', mailbox: one } }),
                },
                {
                  label: 'Delete Mailbox…',
                  destructive: true,
                  onSelect: () =>
                    session.set({ dialog: { kind: 'remove-smart', mailbox: one.id } }),
                },
              ],
            }),
          )}
          {accounts
            .filter(({ on }) => on)
            .map(({ id, name }) => {
              const own = mailboxes.filter((one) => one.account === id && one.parent === null);
              const usual = ROLES.flatMap((role) => own.filter((one) => one.role === role));
              const closed = folded.includes(id);
              return (
                <React.Fragment key={id}>
                  <Head
                    trailing={
                      <Row gapPx={0}>
                        <SignButton
                          size={20}
                          label={t('New Mailbox…')}
                          icon={PLUS}
                          onPress={() =>
                            session.set({ dialog: { kind: 'folder', mailbox: null, account: id } })
                          }
                        />
                        <SignButton
                          size={20}
                          label={t(closed ? 'Expand' : 'Collapse')}
                          icon={closed ? CLOSED : OPEN}
                          onPress={foldOf(id).toggle}
                        />
                      </Row>
                    }
                  >
                    {localize(name)}
                  </Head>
                  {!closed &&
                    [...usual, ...own.filter(({ role }) => role === null)].map((one) =>
                      box(one, 0),
                    )}
                </React.Fragment>
              );
            })}
        </Box>
      </ScrollView>
      <Activity session={session} now={now} />
    </Box>
  );
}
const PLUS = arrow('M12 5.5V18.5M5.5 12H18.5');
