/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  ContextMenu,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  SearchField,
  Stack,
  Text,
  TextInput,
  type KgxIconProps,
  type MenuEntry,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import type { TimeLocale } from '../../../locale/state.js';
import { SIGNS } from '../icons.js';
import type { Place, Recording } from '../library/types.js';
import { clockOf, nameOf, recordingsIn } from '../library/view.js';
import { folderMenu, recordingMenu } from '../menus.js';
import type { VoiceSession } from '../session.js';
import { useLook, useVoice } from './drawing.js';

type Icon = NonNullable<KgxIconProps['icon']>;
export const PLACE_NAMES: Readonly<Record<Place, readonly [Message, Icon]>> = {
  all: ['All Recordings', SIGNS.wave],
  favorites: ['Favorites', SIGNS.star],
  deleted: ['Recently Deleted', SIGNS.bin],
};
const HOVER = { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.06)) } };

/** When a recording was made, as one says it: the time today, else the day. */
export function madeWords(made: number, now: number, system: TimeLocale): string {
  const day = (at: number): string => formatMoment(system, at, { dateStyle: 'short' });
  return day(made) === day(now)
    ? formatMoment(system, made, { timeStyle: 'short' })
    : formatMoment(system, made, { day: 'numeric', month: 'short', year: 'numeric' });
}

function PlaceLine({
  name,
  icon,
  count,
  on,
  menu,
  onPress,
}: {
  readonly name: string;
  readonly icon: Icon;
  readonly count: number;
  readonly on: boolean;
  readonly menu?: readonly MenuEntry[];
  readonly onPress: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const line = (
    <Pressable
      ariaLabel={`${name}, ${count}`}
      ariaSelected={on}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(8),
          width: pct(100),
          height: px(29),
          flexShrink: 0,
          padding: insets(0, 8),
        },
        corners: corners(8, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
        states: on ? {} : HOVER,
      }}
    >
      <KgxIcon icon={icon} size={17} color={colorToken('hueRed')} />
      <Text
        size={13}
        weight={500}
        style={{
          layout: { flexGrow: 1, minWidth: px(0) },
          typography: { truncate: true, align: 'left' },
        }}
      >
        {name}
      </Text>
      <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
        {String(count)}
      </Text>
    </Pressable>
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

/** The name of a recording while it is written. */
export function NameField({
  session,
  recording,
  size,
  align = 'left',
}: {
  readonly session: VoiceSession;
  readonly recording: Recording;
  readonly size: number;
  readonly align?: 'left' | 'center';
}): React.ReactElement {
  const t = useTranslation();
  const [text, setText] = React.useState(() => nameOf(recording, t));
  const ended = React.useRef(false);
  const end = (save: boolean): void => {
    if (ended.current) return;
    ended.current = true;
    const name = text.trim();
    if (save && name !== '' && name !== nameOf(recording, t))
      session.change(recording.id, { name });
    session.set({ naming: null });
  };
  return (
    <TextInput
      autoFocus
      ariaLabel={t('Name')}
      value={text}
      onChange={setText}
      onBlur={() => end(true)}
      onSubmit={() => end(true)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== 'Escape') return;
        event.preventDefault();
        end(false);
      }}
      style={{
        layout: { width: pct(100), padding: insets(0, 4) },
        corners: corners(6, 'superellipse', 1.4),
        typography: { size, weight: 700, lineHeight: 1.35, align },
        material: new SolidMaterial(colorToken('controlFill')),
        border: { width: 0, style: 'none', color: transparentColor },
      }}
    />
  );
}

const RecordingRow = React.memo(function RecordingRow({
  session,
  recording,
  on,
  playing,
  naming,
}: {
  readonly session: VoiceSession;
  readonly recording: Recording;
  readonly on: boolean;
  readonly playing: boolean;
  readonly naming: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const name = localize(nameOf(recording, t));
  const { id, made, seconds, favorite, deleted } = recording;
  const label = t(playing ? 'Pause' : 'Play');
  return (
    <ContextMenu
      aria-label={name}
      items={localizeMenu(recordingMenu(session, recording), localize)}
      style={{ layout: { position: 'relative', width: pct(100) } }}
    >
      <Pressable
        ariaLabel={`${name}, ${clockOf(seconds, false)}`}
        ariaSelected={on}
        onActivate={() => session.choose(id)}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(8),
            width: pct(100),
            height: px(54),
            flexShrink: 0,
            // Beside it is what plays it.
            padding: insets(0, deleted === null ? 42 : 8, 0, 10),
          },
          corners: corners(10, 'superellipse', 1.4),
          material: new SolidMaterial(on ? colorToken('selectionHighlight') : transparentColor),
          states: on ? {} : HOVER,
        }}
      >
        <Stack gapPx={2} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
          {naming ? (
            <NameField session={session} recording={recording} size={13} />
          ) : (
            <Row gapPx={5} align="center">
              <Text
                size={13}
                weight={600}
                style={{ typography: { truncate: true, align: 'left' } }}
              >
                {name}
              </Text>
              {favorite && <KgxIcon icon={SIGNS.starred} size={11} color={colorToken('hueRed')} />}
            </Row>
          )}
          <Row justify="between" gapPx={8}>
            <Text size={11.5} tone="muted">
              {madeWords(made, session.now(), system)}
            </Text>
            <Text size={11.5} tone="muted" style={{ typography: { tabularNums: true } }}>
              {clockOf(seconds, false)}
            </Text>
          </Row>
        </Stack>
      </Pressable>
      {deleted === null && (
        <Pressable
          ariaLabel={`${label}: ${name}`}
          title={label}
          onActivate={() => void session.hear(id)}
          style={{
            layout: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: px(26),
              height: px(26),
              position: 'absolute',
              inset: { right: px(8), top: px(14) },
            },
            corners: corners(13, 'round'),
            material: new SolidMaterial(colorToken('textPrimary', 0.07)),
            states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.14)) } },
          }}
        >
          <KgxIcon icon={playing ? SIGNS.pause : SIGNS.play} size={13} />
        </Pressable>
      )}
    </ContextMenu>
  );
});

function Head({
  children,
  trailing,
}: {
  readonly children: string;
  readonly trailing?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      justify="between"
      align="center"
      style={{ layout: { height: px(30), padding: insets(6, 4, 0, 8), flexShrink: 0 } }}
    >
      <Text size={11} weight={600} tone="muted" role="heading">
        {children}
      </Text>
      {trailing}
    </Row>
  );
}

/** The places and folders, and the recordings of the one that is open. */
export function VoiceSidebar({ session }: { readonly session: VoiceSession }): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const library = useVoice(session);
  const { query, searching, playing, naming } = useLook(session);
  const { place, chosen } = library.preferences;
  const looking = query.trim() === '';
  const shown = (one: Recording): string => localize(nameOf(one, t));
  const rows = recordingsIn(library, place, query, shown);
  const folder = library.folders.find(({ id }) => id === place);
  const count = (id: string): number => recordingsIn(library, id, '').length;
  const places = (['all', 'favorites', 'deleted'] as const).map((id) => {
    const [name, icon] = PLACE_NAMES[id];
    return (
      <PlaceLine
        key={id}
        name={t(name)}
        icon={icon}
        count={count(id)}
        on={looking && place === id}
        onPress={() => session.go(id)}
      />
    );
  });
  const title = !looking
    ? t('Results')
    : folder
      ? localize(folder.name)
      : t(place === 'favorites' || place === 'deleted' ? PLACE_NAMES[place][0] : 'All Recordings');

  return (
    <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
      <Row style={{ layout: { padding: insets(2, 0, 8, 0), flexShrink: 0 } }}>
        <SearchField
          key={searching}
          autoFocus={searching > 0}
          aria-label={t('Search Recordings')}
          placeholder={t('Titles, Transcripts')}
          value={query}
          onChange={(next) => session.set({ query: next })}
        />
      </Row>
      <ScrollView
        ariaLabel={t('Recordings')}
        shadowSizePx={0}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        {places}
        <Head
          trailing={
            <Pressable
              ariaLabel={t('New Folder')}
              title={t('New Folder')}
              onActivate={() => session.set({ dialog: { kind: 'folder', folder: null } })}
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
                states: HOVER,
              }}
            >
              <KgxIcon name="plus" size={13} color={colorToken('textSecondary')} />
            </Pressable>
          }
        >
          {t('My Folders')}
        </Head>
        {library.folders.map(({ id, name }) => (
          <PlaceLine
            key={id}
            name={localize(name)}
            icon={SIGNS.folder}
            count={count(id)}
            on={looking && place === id}
            menu={folderMenu(session, id)}
            onPress={() => session.go(id)}
          />
        ))}
        <Head>{title}</Head>
        {rows.length === 0 && (
          <Text size={12.5} tone="muted" style={{ layout: { padding: insets(6, 8) } }}>
            {t(looking ? 'No Recordings' : 'No Results')}
          </Text>
        )}
        {rows.map((recording) => (
          <RecordingRow
            key={recording.id}
            session={session}
            recording={recording}
            on={recording.id === chosen}
            playing={playing && recording.id === chosen}
            naming={naming === recording.id}
          />
        ))}
      </ScrollView>
    </Stack>
  );
}
