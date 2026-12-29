/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  ContextMenu,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Text,
  type KgxIconProps,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { say } from '../../calendar/library/words.js';
import { SIGNS } from '../icons.js';
import type { Color, ListGroup, Place, ReminderList } from '../library/types.js';
import { allTags, countIn } from '../library/view.js';
import { addEntries, listMenu } from '../menus.js';
import type { RemindersSession } from '../session.js';
import { Drop, ListSign, useLook, useReminders } from './parts.js';

type Icon = NonNullable<KgxIconProps['icon']>;
const TILES: readonly (readonly [place: Place, name: Message, icon: Icon, color: Color])[] = [
  ['today', 'Today', 'calendar', 'hueBlue'],
  ['scheduled', 'Scheduled', 'clock', 'hueRed'],
  ['all', 'All', SIGNS.tray, 'hueViolet'],
  ['flagged', 'Flagged', SIGNS.flagged, 'hueOrange'],
  ['completed', 'Completed', SIGNS.done, 'hueTeal'],
];
const GAP = 8;

function Tile({
  name,
  icon,
  color,
  count,
  day,
  on,
  width,
  onPress,
}: {
  readonly name: string;
  readonly icon: Icon;
  readonly color: Color;
  readonly count: number;
  /** The number of the day, in the place of the icon. */
  readonly day?: string;
  readonly on: boolean;
  readonly width: number;
  readonly onPress: () => void;
}): React.ReactElement {
  const text = colorToken(on ? 'accentForeground' : 'textPrimary');
  return (
    <Pressable
      ariaLabel={`${name}, ${count}`}
      ariaPressed={on}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          justifyContent: 'between',
          alignItems: 'stretch',
          width: px(width),
          height: px(62),
          padding: insets(8, 9),
          flexShrink: 0,
        },
        corners: corners(12, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken(color) : colorToken('textPrimary', 0.06)),
        states: on
          ? {}
          : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.1)) } },
      }}
    >
      <Row justify="between" align="center">
        <Box
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(24),
              height: px(24),
            },
            corners: corners(99, 'round'),
            material: new SolidMaterial(on ? colorToken('accentForeground') : colorToken(color)),
          }}
        >
          {day === undefined ? (
            <KgxIcon
              icon={icon}
              size={15}
              color={on ? colorToken(color) : colorToken('accentForeground')}
            />
          ) : (
            <Text
              size={11.5}
              weight={700}
              style={{
                typography: {
                  tabularNums: true,
                  color: on ? colorToken(color) : colorToken('accentForeground'),
                },
              }}
            >
              {day}
            </Text>
          )}
        </Box>
        <Text size={18} weight={700} style={{ typography: { tabularNums: true, color: text } }}>
          {String(count)}
        </Text>
      </Row>
      <Text
        size={12}
        weight={600}
        style={{
          layout: { width: pct(100) },
          typography: {
            truncate: true,
            align: 'left',
            color: on ? text : colorToken('textSecondary'),
          },
        }}
      >
        {name}
      </Text>
    </Pressable>
  );
}

function Head({
  children,
  trailing,
}: {
  readonly children: string;
  readonly trailing?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row justify="between" align="center" style={{ layout: { padding: insets(14, 6, 4, 8) } }}>
      <Text size={11} weight={600} tone="muted">
        {children}
      </Text>
      {trailing}
    </Row>
  );
}

function ListLine({
  session,
  list,
  count,
  on,
  inner,
}: {
  readonly session: RemindersSession;
  readonly list: ReminderList;
  readonly count: number;
  readonly on: boolean;
  readonly inner: boolean;
}): React.ReactElement {
  const localize = useLocalize();
  const line = (
    <ContextMenu
      aria-label={list.name}
      items={localizeMenu(listMenu(session, list), localize)}
      style={{ layout: { width: pct(100) } }}
    >
      <Pressable
        ariaLabel={`${localize(list.name)}, ${count}`}
        ariaSelected={on}
        onActivate={() => session.go(list.id)}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
            height: px(32),
            padding: insets(0, 8, 0, inner ? 22 : 8),
          },
          corners: corners(9, 'superellipse', 1.4),
          material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
          states: on
            ? {}
            : { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
        }}
      >
        <ListSign list={list} size={22} />
        <Text
          size={13}
          weight={500}
          style={{
            layout: { flexGrow: 1, minWidth: px(0) },
            typography: { truncate: true, align: 'left' },
          }}
        >
          {localize(list.name)}
        </Text>
        <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
          {String(count)}
        </Text>
      </Pressable>
    </ContextMenu>
  );
  if (list.rules) return line;
  return (
    <Drop
      id={`list ${list.id}`}
      onDrop={(ids) => session.move(ids, { list: list.id, section: null, before: null })}
    >
      {line}
    </Drop>
  );
}

function GroupLine({
  session,
  group,
}: {
  readonly session: RemindersSession;
  readonly group: ListGroup;
}): React.ReactElement {
  const localize = useLocalize();
  return (
    <ContextMenu
      aria-label={group.name}
      items={localizeMenu(
        [
          {
            label: 'Rename…',
            onSelect: () => session.set({ dialog: { kind: 'group', group: group.id } }),
          },
          {
            label: 'Delete Group Only',
            destructive: true,
            onSelect: () => session.removeGroup(group.id),
          },
        ],
        localize,
      )}
      style={{ layout: { width: pct(100) } }}
    >
      <Pressable
        ariaLabel={group.name}
        ariaExpanded={!group.closed}
        onActivate={() => session.foldGroup(group.id, !group.closed)}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            width: pct(100),
            height: px(30),
            padding: insets(0, 8),
          },
          corners: corners(9, 'superellipse', 1.4),
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } },
        }}
      >
        <KgxIcon
          name={group.closed ? 'chevron-right' : 'chevron-down'}
          size={13}
          color={colorToken('textMuted')}
        />
        <Text
          size={13}
          weight={600}
          style={{
            layout: { flexGrow: 1, minWidth: px(0) },
            typography: { truncate: true, align: 'left' },
          }}
        >
          {group.name}
        </Text>
      </Pressable>
    </ContextMenu>
  );
}

/** What can be opened: the places that are always there, the lists of the person, and the tags. */
export function RemindersSidebar({
  session,
  width,
  now,
}: {
  readonly session: RemindersSession;
  readonly width: number;
  readonly now: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const library = useReminders(session);
  const { query, searching, tags } = useLook(session);
  const [adding, setAdding] = React.useState(false);
  const { place } = library.preferences;
  const counts = React.useMemo(() => {
    const places = [...TILES.map(([id]) => id), ...library.lists.map(({ id }) => id)];
    return new Map(places.map((id) => [id, countIn(library, id, now)]));
  }, [library, now]);
  const known = React.useMemo(() => allTags(library), [library]);
  const looking = query.trim() === '' && tags.length === 0;
  // Two tiles beside each other, and the space around them.
  const tile = Math.floor((width - 20 - GAP) / 2);
  const line = (list: ReminderList, inner: boolean): React.ReactElement => (
    <ListLine
      key={list.id}
      session={session}
      list={list}
      count={counts.get(list.id) ?? 0}
      on={looking && place === list.id}
      inner={inner}
    />
  );

  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
        },
      }}
    >
      <Box style={{ layout: { padding: insets(2, 0, 10, 0) } }}>
        <SearchField
          key={searching}
          autoFocus={searching > 0}
          aria-label={t('Search Reminders')}
          placeholder={t('Search')}
          value={query}
          onChange={(next) => session.set({ query: next })}
        />
      </Box>
      <ScrollView
        ariaLabel={t('Lists')}
        shadowSizePx={0}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        <Row wrap gapPx={GAP}>
          {TILES.map(([id, name, icon, color], index) => (
            <Tile
              key={id}
              name={t(name)}
              icon={icon}
              color={color}
              count={counts.get(id) ?? 0}
              {...(id === 'today' ? { day: say(now, { day: 'numeric' }, system) } : {})}
              on={looking && place === id}
              // The last one has no other beside it.
              width={index === TILES.length - 1 && index % 2 === 0 ? tile * 2 + GAP : tile}
              onPress={() => session.go(id)}
            />
          ))}
        </Row>
        <Head
          trailing={
            <ActionMenu
              open={adding}
              onOpenChange={setAdding}
              aria-label={t('Add List')}
              items={localizeMenu(addEntries(session), localize)}
              trigger={
                <Pressable
                  ariaLabel={t('Add List')}
                  title={t('Add List')}
                  onActivate={() => setAdding(!adding)}
                  style={{
                    layout: {
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: px(24),
                      height: px(20),
                    },
                    corners: corners(6, 'round'),
                    material: new SolidMaterial(transparentColor),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) },
                    },
                  }}
                >
                  <KgxIcon name="plus" size={13} color={colorToken('textSecondary')} />
                </Pressable>
              }
            />
          }
        >
          {t('My Lists')}
        </Head>
        {library.lists.filter(({ group }) => group === null).map((list) => line(list, false))}
        {library.groups.map((group) => (
          <React.Fragment key={group.id}>
            <GroupLine session={session} group={group} />
            {!group.closed &&
              library.lists
                .filter((list) => list.group === group.id)
                .map((list) => line(list, true))}
          </React.Fragment>
        ))}
        {known.length > 0 && (
          <>
            <Head>{t('Tags')}</Head>
            <Row wrap gapPx={5} style={{ layout: { padding: insets(2, 4, 16, 4) } }}>
              {known.map((tag) => {
                const on = tags.includes(tag);
                return (
                  <Pressable
                    key={tag}
                    ariaLabel={tag}
                    ariaPressed={on}
                    onActivate={() => session.toggleTag(tag)}
                    style={{
                      layout: { padding: insets(3, 9) },
                      corners: corners(99, 'round'),
                      material: new SolidMaterial(
                        on ? colorToken('accent') : colorToken('textPrimary', 0.08),
                      ),
                    }}
                  >
                    <Text
                      size={12}
                      weight={500}
                      style={{
                        typography: { color: colorToken(on ? 'accentForeground' : 'textPrimary') },
                      }}
                    >
                      {`#${tag}`}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>
          </>
        )}
      </ScrollView>
    </Box>
  );
}
