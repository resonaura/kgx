/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Button, Input, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { PHOTO_ICONS } from '../icons.js';
import { faceOf, groupsBy, type Memory, type Span } from '../library/times.js';
import type { LibraryPhoto } from '../library/types.js';
import type { PhotosSession, PhotosViewState } from '../session.js';
import { Cards, Nothing } from '../view/cards.js';
import { groupName, memoryName } from '../view/names.js';
import { PhotoPicture } from '../view/picture.js';

interface PartProps {
  readonly session: PhotosSession;
  readonly state: PhotosViewState;
}

/** Years, or months: a press goes nearer. */
export function Periods({
  session,
  photos,
  span,
  onOpen,
}: {
  readonly session: PhotosSession;
  readonly photos: readonly LibraryPhoto[];
  readonly span: Extract<Span, 'month' | 'year'>;
  /** The first photo of the one that was pressed. */
  readonly onOpen: (id: string) => void;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const cards = React.useMemo(
    () =>
      groupsBy(photos, span)
        .toReversed()
        .map((group) => {
          // The year or the month is its name here, and the place stands below.
          const [name] = groupName(system, { ...group, place: null }, span);
          return {
            id: group.id,
            name,
            more: group.place ?? '',
            face: faceOf(group.photos),
            onPress: () => onOpen(group.photos[0]?.id ?? ''),
          };
        }),
    [photos, span, system, onOpen],
  );
  return (
    <Cards
      session={session}
      cards={cards}
      label={span === 'year' ? t('Years') : t('Months')}
      width={span === 'year' ? 420 : 300}
      height={span === 'year' ? 230 : 190}
    />
  );
}

export function Memories({
  session,
  of,
}: {
  readonly session: PhotosSession;
  readonly of: 'all' | 'trips';
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const memories: readonly Memory[] = session
    .memories()
    .filter((memory) => of === 'all' || memory.of === 'trip');
  if (memories.length === 0)
    return of === 'trips' ? (
      <Nothing icon={PHOTO_ICONS.trips} title={t('No Trips Yet')}>
        {t('Photos taken far from home over a few days appear here as a trip.')}
      </Nothing>
    ) : (
      <Nothing icon={PHOTO_ICONS.memories} title={t('No Memories Yet')}>
        {t('Days, trips and people with enough photos appear here by themselves.')}
      </Nothing>
    );
  return (
    <Cards
      session={session}
      label={of === 'trips' ? t('Trips') : t('Memories')}
      playLabel={t('Slideshow')}
      cards={memories.map((memory) => {
        const [name, more] = memoryName(memory, system, t);
        return {
          id: memory.id,
          name,
          more,
          face: faceOf(memory.photos),
          onPress: () => session.go(`memory:${memory.id}`),
          onPlay: () => session.set({ slideshow: memory.photos.map(({ id }) => id) }),
        };
      })}
    />
  );
}

export function People({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const people = React.useMemo(() => {
    const by = new Map<string, LibraryPhoto[]>();
    for (const photo of state.photos) {
      if (photo.hidden || photo.deletedAt !== null) continue;
      for (const name of photo.people) by.set(name, [...(by.get(name) ?? []), photo]);
    }
    return [...by].toSorted((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]));
  }, [state.photos]);
  if (people.length === 0)
    return (
      <Nothing icon="users" title={t('Name the People and Pets')}>
        {t(
          'Open a photo, show its information and write who is in it. Everyone gets a place here.',
        )}
      </Nothing>
    );
  return (
    <Cards
      session={session}
      label={t('People & Pets')}
      width={170}
      height={170}
      round={26}
      cards={people.map(([name, photos]) => ({
        id: name,
        name,
        more: t('Photos: {count}', { count: photos.length }),
        face: faceOf(photos),
        onPress: () => session.go(`person:${name}`),
      }))}
    />
  );
}

/** Photos that look the same, side by side, with a button that leaves the best of them. */
export function Duplicates({ session, state }: PartProps): React.ReactElement {
  const t = useTranslation();
  const { twins, reading } = state;
  if (twins.length === 0)
    return (
      <Nothing icon="copy" title={reading ? t('Looking for Duplicates…') : t('No Duplicates')}>
        {reading
          ? t('{done} of {count} photos were compared.', { done: reading.done, count: reading.all })
          : t('Photos that look the same appear here, also in another size or format.')}
      </Nothing>
    );
  return (
    <ScrollView
      ariaLabel={t('Duplicates')}
      shadowSizePx={0}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Stack gapPx={18} style={{ layout: { padding: insets(14, 18, 40, 18) } }}>
        <Row align="center" justify="between">
          <Text size={13} tone="secondary">
            {t('The best copy stays with everything written about all of them.')}
          </Text>
          <Button size="sm" onClick={() => twins.forEach((group) => session.merge(group))}>
            {t('Merge All')}
          </Button>
        </Row>
        {twins.map((group) => (
          <Stack key={group[0]?.id} gapPx={8}>
            <Row align="center" justify="between">
              <Text size={13} weight={600}>
                {t('Copies: {count}', { count: group.length })}
              </Text>
              <Button size="sm" variant="primary" onClick={() => session.merge(group)}>
                {t('Merge')}
              </Button>
            </Row>
            <Row wrap gapPx={8}>
              {group.map((photo) => (
                <Stack key={photo.id} gapPx={4} style={{ layout: { width: px(168) } }}>
                  <Box style={{ layout: { width: px(168), height: px(126), overflow: 'hidden' } }}>
                    <PhotoPicture session={session} photo={photo} />
                  </Box>
                  <Text size={11} style={{ typography: { truncate: true } }}>
                    {photo.filename}
                  </Text>
                  <Text size={11} tone="muted">
                    {`${photo.width ?? '?'} × ${photo.height ?? '?'}`}
                  </Text>
                </Stack>
              ))}
            </Row>
          </Stack>
        ))}
      </Stack>
    </ScrollView>
  );
}

/** Asks for the password of the lock screen before hidden photos are shown. */
export function LockedAway({ session }: { readonly session: PhotosSession }): React.ReactElement {
  const t = useTranslation();
  const [password, setPassword] = React.useState('');
  const [answer, setAnswer] = React.useState<'none' | 'asking' | 'wrong'>('none');
  const { verify } = session;
  const open = async (): Promise<void> => {
    if (verify) {
      setAnswer('asking');
      const right = await verify(password).catch(() => false);
      setPassword('');
      setAnswer(right ? 'none' : 'wrong');
      if (!right) return;
    }
    session.set({ unlocked: true });
  };
  return (
    <Nothing
      icon="lock"
      title={t('Hidden Photos Are Locked')}
      action={
        <Stack align="center" gapPx={10} style={{ layout: { padding: insets(8, 0) } }}>
          {verify && (
            <Input
              type="password"
              aria-label={t('Password')}
              placeholder={t('Password')}
              value={password}
              onChange={setPassword}
              onSubmit={() => void open()}
              style={{
                layout: { width: px(220) },
                material: new SolidMaterial(colorToken('controlFill')),
              }}
            />
          )}
          {answer === 'wrong' && (
            <Text size={12} tone="critical">
              {t('Wrong password. Try again.')}
            </Text>
          )}
          <Button
            variant="primary"
            disabled={answer === 'asking' || (verify !== undefined && password === '')}
            onClick={() => void open()}
          >
            {t('Show Hidden Photos')}
          </Button>
        </Stack>
      }
    >
      {verify
        ? t('Enter the password of your lock screen to see them.')
        : t('They stay out of the library, albums, search and memories.')}
    </Nothing>
  );
}
