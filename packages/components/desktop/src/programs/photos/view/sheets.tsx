/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Input, KgxIcon, Pressable, Row, Select, Stack, Text } from '@kgx/ui';
import { useTranslation, type Message } from '../../../locale/i18n.js';
import { Ask } from '../../ask.js';
import { TESTS, takenBy } from '../library/rules.js';
import { KINDS, type AlbumRule, type RuleField, type RuleTest } from '../library/types.js';
import type { PhotosSession, PhotosViewState } from '../session.js';
import { KIND_NAMES } from './names.js';

const FIELDS: Readonly<Record<RuleField, Message>> = {
  date: 'Date',
  favorite: 'Favorite',
  keyword: 'Keyword',
  person: 'Person or Pet',
  camera: 'Camera',
  lens: 'Lens',
  kind: 'Media Type',
  title: 'Title',
  edited: 'Edited',
  iso: 'ISO',
  place: 'Place',
};
const TEST_NAMES: Readonly<Record<RuleTest, Message>> = {
  is: 'is',
  'is-not': 'is not',
  contains: 'contains',
  before: 'is before',
  after: 'is after',
  over: 'is over',
  under: 'is under',
};
const FIRST: AlbumRule = { field: 'favorite', test: 'is', value: '' };
const NO_VALUE: ReadonlySet<RuleField> = new Set(['favorite', 'edited']);

const fieldOf = (text: string): RuleField | undefined =>
  Object.keys(FIELDS).find((one): one is RuleField => one === text);

function Rule({
  rule,
  only,
  onChange,
  onRemove,
}: {
  readonly rule: AlbumRule;
  readonly only: boolean;
  readonly onChange: (rule: AlbumRule) => void;
  readonly onRemove: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const { field, test, value } = rule;
  return (
    <Row align="center" gapPx={6}>
      <Select
        size="sm"
        aria-label={t('What it is about')}
        items={Object.entries(FIELDS).map(([one, name]) => ({ value: one, label: t(name) }))}
        value={field}
        onChange={(text) => {
          const next = fieldOf(text) ?? field;
          const [first = 'is'] = TESTS[next];
          onChange({ field: next, test: first, value: next === 'kind' ? KINDS[0] : '' });
        }}
        style={{ layout: { width: px(132), flexShrink: 0 } }}
      />
      <Select<RuleTest>
        size="sm"
        aria-label={t('How it is compared')}
        items={TESTS[field].map((one) => ({ value: one, label: t(TEST_NAMES[one]) }))}
        value={test}
        onChange={(next) => onChange({ ...rule, test: next })}
        style={{ layout: { width: px(112), flexShrink: 0 } }}
      />
      <Row style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        {field === 'kind' ? (
          <Select
            size="sm"
            aria-label={t('Media Type')}
            items={KINDS.map((kind) => ({ value: kind, label: t(KIND_NAMES[kind]) }))}
            value={KINDS.find((kind) => kind === value) ?? KINDS[0]}
            onChange={(kind) => onChange({ ...rule, value: kind })}
          />
        ) : (
          !NO_VALUE.has(field) && (
            <Input
              size="sm"
              aria-label={t('Value')}
              type={field === 'date' ? 'date' : field === 'iso' ? 'number' : 'text'}
              value={value}
              onChange={(next) => onChange({ ...rule, value: next })}
            />
          )
        )}
      </Row>
      <Pressable
        ariaLabel={t('Remove Rule')}
        disabled={only}
        onActivate={onRemove}
        style={{
          layout: { padding: insets(4) },
          corners: corners(99, 'round'),
          material: new SolidMaterial(transparentColor),
          opacity: only ? 0.3 : 1,
          states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.08)) } },
        }}
      >
        <KgxIcon name="minus" size={13} color={colorToken('textSecondary')} />
      </Pressable>
    </Row>
  );
}

/** Asks for the name of an album, and for what comes into a smart one. */
export function AlbumSheet({
  session,
  state,
  sheet,
}: {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
  readonly sheet: NonNullable<PhotosViewState['albumSheet']>;
}): React.ReactElement {
  const t = useTranslation();
  const old = state.albums.find(({ id }) => id === sheet.id);
  const [name, setName] = React.useState(old?.name ?? '');
  const [all, setAll] = React.useState(old?.rules?.all ?? true);
  // A row of the list keeps its place, and its fields, when another one goes.
  const [rules, setRules] = React.useState<readonly (AlbumRule & { readonly key: number })[]>(() =>
    (old?.rules?.of ?? [FIRST]).map((rule, key) => ({ ...rule, key })),
  );
  const close = (): void => session.set({ albumSheet: null });
  const kept = rules.map(({ field, test, value }): AlbumRule => ({ field, test, value }));
  const fit = sheet.smart
    ? state.photos.filter(
        (photo) => !photo.hidden && photo.deletedAt === null && takenBy(photo, { all, of: kept }),
      ).length
    : 0;
  const keep = (): void => {
    const id = old?.id ?? `album-${Date.now().toString(36)}`;
    const album = {
      id,
      name: name.trim() || t(sheet.smart ? 'Smart Album' : 'New Album'),
      // What was chosen when the album was asked for is the first thing in it.
      photos: old?.photos ?? (sheet.smart ? [] : [...state.chosen]),
      ...(sheet.smart ? { rules: { all, of: kept } } : {}),
    };
    session.setAlbums((albums) =>
      old ? albums.map((one) => (one.id === id ? album : one)) : [...albums, album],
    );
    close();
    if (!old) session.go(`album:${id}`);
  };
  const title = old
    ? sheet.smart
      ? t('Edit Smart Album')
      : t('Rename Album')
    : sheet.smart
      ? t('New Smart Album')
      : t('New Album');
  return (
    <Ask
      title={title}
      confirm={old ? 'Save' : 'Create'}
      width={sheet.smart ? 480 : 340}
      onConfirm={keep}
      onClose={close}
    >
      <Stack gapPx={12}>
        <Input
          autoFocus
          aria-label={t('Album Name')}
          placeholder={t('Album Name')}
          value={name}
          onChange={setName}
          onSubmit={keep}
        />
        {sheet.smart && (
          <>
            <Row align="center" gapPx={8}>
              <Text size={12}>{t('Photos that match')}</Text>
              <Select
                size="sm"
                aria-label={t('Photos that match')}
                items={[
                  { value: 'all', label: t('all of the rules') },
                  { value: 'any', label: t('any of the rules') },
                ]}
                value={all ? 'all' : 'any'}
                onChange={(value) => setAll(value === 'all')}
              />
            </Row>
            <Stack gapPx={6}>
              {rules.map((rule) => (
                <Rule
                  key={rule.key}
                  rule={rule}
                  only={rules.length === 1}
                  onChange={(next) =>
                    setRules(
                      rules.map((one) => (one.key === rule.key ? { ...next, key: one.key } : one)),
                    )
                  }
                  onRemove={() => setRules(rules.filter((one) => one.key !== rule.key))}
                />
              ))}
            </Stack>
            <Row align="center" justify="between">
              <Pressable
                ariaLabel={t('Add Rule')}
                onActivate={() =>
                  setRules([
                    ...rules,
                    { ...FIRST, key: Math.max(...rules.map(({ key }) => key)) + 1 },
                  ])
                }
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    gap: px(5),
                    padding: insets(4, 8),
                  },
                  corners: corners(99, 'round'),
                  material: new SolidMaterial(colorToken('textPrimary', 0.07)),
                }}
              >
                <KgxIcon name="plus" size={11} />
                <Text size={12}>{t('Add Rule')}</Text>
              </Pressable>
              <Text size={12} tone="secondary">
                {t('Photos: {count}', { count: fit })}
              </Text>
            </Row>
          </>
        )}
      </Stack>
    </Ask>
  );
}

/** Asked before a photo goes for good. */
export function EraseSheet({
  session,
  ids,
}: {
  readonly session: PhotosSession;
  readonly ids: readonly string[];
}): React.ReactElement {
  const t = useTranslation();
  const close = (): void => session.set({ erasing: null });
  return (
    <Ask
      title={t('Delete Permanently? Photos: {count}', { count: ids.length })}
      description={t('Files of this computer go to the Trash. Photos of a server stay there.')}
      confirm="Delete"
      destructive
      onClose={close}
      onConfirm={() => {
        close();
        void session.erase(ids);
      }}
    />
  );
}
