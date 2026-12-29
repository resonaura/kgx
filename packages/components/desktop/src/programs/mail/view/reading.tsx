/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  autoLength,
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import {
  ActionMenu,
  Box,
  Button,
  Heading,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Text,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { SIGNS, type Source } from '../icons.js';
import { shownName, writeAddress } from '../library/people.js';
import { topicOf } from '../library/sort.js';
import type { Address, Message } from '../library/types.js';
import { conversation } from '../library/view.js';
import { messageMenu } from '../menus.js';
import { FLAG_COLORS } from '../names.js';
import type { MailSession } from '../session.js';
import { Attachments } from './files.js';
import { Page } from './page.js';
import { Face, longTime, Nothing, shortTime, SignButton, useLook, useMail } from './parts.js';
import { ask, paperColor } from '../html/open.js';

function Strip({
  icon,
  children,
  action,
  onPress,
}: {
  readonly icon: Source;
  readonly children: string;
  readonly action: string;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Row
      align="center"
      gapPx={9}
      style={{
        layout: { width: pct(100), padding: insets(7, 8, 7, 12), margin: insets(0, 0, 10, 0) },
        corners: corners(11, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('textPrimary', 0.05)),
      }}
    >
      <KgxIcon icon={icon} size={16} color={colorToken('textSecondary')} />
      <Text
        size={12}
        tone="secondary"
        style={{ layout: { flexGrow: 1, minWidth: px(0), width: px(0) } }}
      >
        {children}
      </Text>
      <Button size="sm" onClick={onPress}>
        {action}
      </Button>
    </Row>
  );
}

function People({
  session,
  label,
  people,
}: {
  readonly session: MailSession;
  readonly label: string;
  readonly people: readonly Address[];
}) {
  const localize = useLocalize();
  if (people.length === 0) return null;
  return (
    <Row wrap gapPx={4} align="center">
      <Text size={12} tone="muted">
        {label}
      </Text>
      {people.map((who) => (
        <Person key={who.address} session={session} who={who} size={12} localize={localize} />
      ))}
    </Row>
  );
}

/** A name with what can be done about the person. */
function Person({
  session,
  who,
  size,
  weight = 400,
  localize,
}: {
  readonly session: MailSession;
  readonly who: Address;
  readonly size: number;
  readonly weight?: 400 | 600;
  readonly localize: ReturnType<typeof useLocalize>;
}): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  const vip = session.isVip(who);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      aria-label={shownName(who)}
      items={localizeMenu(
        [
          { label: 'New Message', onSelect: () => void session.desk.write([who]) },
          { label: 'Copy Address', onSelect: () => session.host.copy(who.address) },
          {
            label: vip ? 'Remove from VIPs' : 'Add to VIPs',
            onSelect: () => session.toggleVip(who),
          },
          'separator',
          {
            label: session.isBlocked(who) ? 'Unblock Contact' : 'Block Contact',
            onSelect: () => session.block(who),
          },
        ],
        localize,
      )}
      trigger={
        <Pressable
          ariaLabel={writeAddress(who)}
          title={who.address}
          onActivate={() => setOpen(!open)}
          style={{
            layout: { padding: insets(1, 4), margin: insets(0, -4) },
            corners: corners(6, 'round'),
            material: new SolidMaterial(open ? colorToken('selectionHighlight') : transparentColor),
            states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
          }}
        >
          <Text size={size} weight={weight} style={{ typography: { truncate: true } }}>
            {shownName(who)}
          </Text>
        </Pressable>
      }
    />
  );
}

function Letter({
  session,
  message,
  open,
  alone,
  now,
  width,
}: {
  readonly session: MailSession;
  readonly message: Message;
  readonly open: boolean;
  readonly alone: boolean;
  readonly now: number;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { preferences } = useMail(session);
  const { zoom } = useLook(session);
  const { reader } = session;
  const all = React.useSyncExternalStore(
    reader.value.subscribe,
    reader.value.state,
    reader.value.state,
  );
  const reading = all[message.id];
  const [more, setMore] = React.useState(false);
  const missing = reading === undefined;
  React.useEffect(() => {
    if (open && missing) void reader.load(message);
  }, [reader, open, missing, message]);
  const fold = (): void =>
    session.set({ folds: { ...session.view.state().folds, [message.id]: !open } });
  const { from, to, cc, leave, flag } = message;
  const junk = session.role(message) === 'junk';
  const paper = reading?.paper;
  const own = paper?.own ?? false;
  const inside = width - 32;
  const vip = session.isVip(from);
  const head = (
    <Box style={{ layout: { display: 'flex', direction: 'row', gap: px(11), width: pct(100) } }}>
      <Face who={from} />
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(2),
            flexGrow: 1,
            width: px(0),
            minWidth: px(0),
          },
        }}
      >
        <Row align="center" gapPx={5}>
          {vip && <KgxIcon icon={SIGNS.starred} size={13} color={colorToken('hueYellow')} />}
          {alone || open ? (
            <Person session={session} who={from} size={13.5} weight={600} localize={localize} />
          ) : (
            <Text size={13.5} weight={600} style={{ typography: { truncate: true } }}>
              {shownName(from)}
            </Text>
          )}
        </Row>
        {open ? (
          <>
            <People session={session} label={t('To:')} people={to} />
            <People session={session} label={t('Cc:')} people={cc} />
          </>
        ) : (
          <Text size={12.5} tone="secondary" style={{ typography: { truncate: true } }}>
            {message.excerpt}
          </Text>
        )}
      </Box>
      <Row align="center" gapPx={2} style={{ layout: { flexShrink: 0, height: px(24) } }}>
        {flag && <KgxIcon icon={SIGNS.flagged} size={14} color={colorToken(FLAG_COLORS[flag])} />}
        <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
          {open ? longTime(message.at, system) : shortTime(message.at, now, t, system)}
        </Text>
        {open && (
          <>
            <SignButton
              label={t('Reply')}
              icon={SIGNS.answer}
              onPress={() => void session.desk.answer(message, 'answer')}
            />
            <ActionMenu
              open={more}
              onOpenChange={setMore}
              aria-label={t('More')}
              items={localizeMenu(messageMenu(session, [message]), localize)}
              trigger={<SignButton label={t('More')} icon={MORE} onPress={() => setMore(!more)} />}
            />
          </>
        )}
      </Row>
    </Box>
  );
  return (
    <Box
      role="article"
      ariaLabel={`${shownName(from)}, ${longTime(message.at, system)}`}
      dataKind="mail-letter"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          padding: insets(13, 16, open ? 18 : 13, 16),
        },
        corners: corners(16, 'superellipse', 1.4),
        material: new SolidMaterial(alone ? transparentColor : colorToken('textPrimary', 0.035)),
      }}
    >
      {alone || open ? (
        head
      ) : (
        <Pressable
          ariaLabel={t('Expand')}
          ariaExpanded={false}
          onActivate={fold}
          style={{ layout: { width: pct(100), padding: insets(0), alignItems: 'stretch' } }}
        >
          <Box style={{ layout: { width: pct(100) }, pointerEvents: 'none' }}>{head}</Box>
        </Pressable>
      )}
      {open && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              width: pct(100),
              padding: insets(14, 0, 0, 0),
            },
          }}
        >
          {junk && (
            <Strip
              icon={SIGNS.junk}
              action={t('Not Junk')}
              onPress={() => session.junk([message.id], false)}
            >
              {t(
                'This message was marked as junk. Do not open its links if you do not know who sent it.',
              )}
            </Strip>
          )}
          {!junk && leave !== null && (
            <Strip
              icon={SIGNS.every}
              action={t('Unsubscribe')}
              onPress={() => session.set({ dialog: { kind: 'leave', message: message.id } })}
            >
              {t('This message is from a mailing list.')}
            </Strip>
          )}
          {reading && paper && paper.remote.length > 0 && !reading.remote && (
            <Strip
              icon={SIGNS.shield}
              action={t('Load Remote Content')}
              onPress={() => void reader.fetch(message.id)}
            >
              {t(
                'This message has pictures that are not loaded, so that the sender does not learn that you read it.',
              )}
            </Strip>
          )}
          {reading?.trouble && (
            <Text size={12.5} tone="critical">
              {phraseWords(reading.trouble, t)}
            </Text>
          )}
          {reading && paper && (
            <Box
              style={{
                layout: { width: pct(100), padding: insets(own ? 14 : 0), overflow: 'hidden' },
                corners: corners(own ? 12 : 0, 'round'),
                ...(own ? { material: new SolidMaterial(paperColor(paper.behind)) } : {}),
              }}
            >
              <Page
                parts={paper.parts}
                pictures={reading.pictures}
                own={own}
                zoom={zoom}
                size={preferences.textSize}
                mono={preferences.monoPlain && reading.body?.html === null}
                quoteColors={preferences.quoteColors}
                width={inside - (own ? 28 : 0)}
                onLink={(url) => follow(session, url)}
              />
            </Box>
          )}
          <Attachments session={session} message={message} pictures={reading?.pictures ?? {}} />
        </Box>
      )}
    </Box>
  );
}

const MORE: Source = {
  body: '<g fill="currentColor"><circle cx="6" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="18" cy="12" r="1.7"/></g>',
  width: 24,
  height: 24,
};

/** Mail addresses open a letter here; everything else is for the browser. */
export function follow(session: MailSession, url: string): void {
  if (!/^mailto:/i.test(url)) return session.host.openLink(url);
  const { to, subject, body } = ask(url);
  void session.desk.write(to, subject, body);
}

/** The conversation that is open. */
export function ReadingPane({
  session,
  now,
  width,
}: {
  readonly session: MailSession;
  readonly now: number;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const library = useMail(session);
  const { chosen, folds } = useLook(session);
  const { threads, newestOnTop } = library.preferences;
  const last = chosen.at(-1);
  const current = last === undefined ? undefined : library.messages.find(({ id }) => id === last);
  if (chosen.length > 1)
    return <Nothing>{t('{count} messages selected', { count: chosen.length })}</Nothing>;
  if (!current) return <Nothing>{t('No Message Selected')}</Nothing>;
  const all = threads ? conversation(library, current) : [current];
  const shown = newestOnTop ? all.toReversed() : all;
  const room = Math.min(width, 860);
  return (
    <ScrollView
      key={current.thread}
      ariaLabel={t('Message')}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            gap: px(8),
            width: px(room),
            padding: insets(2, 14, 28, 14),
            margin: { left: autoLength, right: autoLength },
          },
        }}
      >
        <Heading
          level={2}
          size={20}
          weight={700}
          style={{ layout: { padding: insets(2, 16, 6, 16), width: pct(100) } }}
        >
          {topicOf(current.subject) || t('No Subject')}
        </Heading>
        {shown.map((message) => (
          <Letter
            key={message.id}
            session={session}
            message={message}
            alone={all.length === 1}
            // The newest is open, and those that were not read.
            open={folds[message.id] ?? (message.id === all.at(-1)?.id || message.id === current.id)}
            now={now}
            width={room - 28}
          />
        ))}
      </Box>
    </ScrollView>
  );
}
