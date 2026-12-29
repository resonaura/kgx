/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  DateField,
  formatFileSize,
  Input,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
  useUiLanguage,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { formatMoment, useSystemTimeLocale } from '../../../locale/system.js';
import { dateOfWall, wallOfDate } from '../../calendar/session.js';
import { tidyKeywords } from '../../media/keywords.js';
import { exposureLabel } from '../../media/shot.js';
import { formatDuration } from '../../media/types.js';
import { HistogramView } from '../../viewer/inspect/film.js';
import { PlacePreview } from '../collections/map.js';
import { PHOTO_ICONS } from '../icons.js';
import type { LibraryPhoto, NotePatch } from '../library/types.js';
import type { PhotosSession } from '../session.js';

const WIDTH = 272;
const INNER = WIDTH - 32;

/** Words in a row that can be taken away, and a field for one more. */
function Words({
  words,
  label,
  onChange,
}: {
  readonly words: readonly string[];
  readonly label: string;
  readonly onChange: (words: readonly string[]) => void;
}): React.ReactElement {
  const t = useTranslation();
  const [text, setText] = React.useState('');
  const add = (): void => {
    const next = tidyKeywords([...words, ...text.split(/[,;]/)]);
    setText('');
    if (next.length > words.length) onChange(next);
  };
  return (
    <Stack gapPx={6}>
      {words.length > 0 && (
        <Row wrap gapPx={4}>
          {words.map((word) => (
            <Row
              key={word}
              align="center"
              gapPx={2}
              style={{
                layout: { padding: insets(2, 4, 2, 9), maxWidth: px(INNER) },
                corners: corners(99, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.08)),
              }}
            >
              <Text
                size={11}
                style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
              >
                {word}
              </Text>
              <Pressable
                ariaLabel={t('Remove {name}', { name: word })}
                onActivate={() => onChange(words.filter((other) => other !== word))}
                style={{
                  layout: { padding: insets(3) },
                  corners: corners(99, 'round'),
                  material: new SolidMaterial(transparentColor),
                }}
              >
                <KgxIcon name="close" size={9} color={colorToken('textSecondary')} />
              </Pressable>
            </Row>
          ))}
        </Row>
      )}
      <Input
        aria-label={label}
        placeholder={label}
        value={text}
        onChange={setText}
        onSubmit={add}
        onBlur={add}
      />
    </Stack>
  );
}

/** A field that is written down when the person leaves it. */
function Line({
  value,
  label,
  onKeep,
}: {
  readonly value: string;
  readonly label: string;
  readonly onKeep: (value: string) => void;
}): React.ReactElement {
  const [text, setText] = React.useState(value);
  React.useEffect(() => setText(value), [value]);
  const keep = (): void => {
    if (text.trim() !== value) onKeep(text.trim());
  };
  return (
    <Input
      aria-label={label}
      placeholder={label}
      value={text}
      onChange={setText}
      onSubmit={keep}
      onBlur={keep}
    />
  );
}

/** The wall clock where the person is, for the field of a date. */
const wallOf = (at: number): number => at - new Date(at).getTimezoneOffset() * 60_000;
const momentOf = (wall: number): number => {
  const date = new Date(wall);
  return new Date(
    date.getUTCFullYear(),
    date.getUTCMonth(),
    date.getUTCDate(),
    date.getUTCHours(),
    date.getUTCMinutes(),
  ).getTime();
};

function useCamera({ shot }: LibraryPhoto): readonly (readonly [string, string])[] {
  const t = useTranslation();
  const { locale } = useUiLanguage();
  const number = (value: number): string =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(value);
  return [
    ['ISO', shot?.iso?.toString()],
    [t('Focal Length'), shot?.focal && t('{length} mm', { length: number(shot.focal) })],
    [t('Exposure Bias'), shot?.bias === undefined ? undefined : `${number(shot.bias)} EV`],
    [t('Aperture'), shot?.aperture && `ƒ/${number(shot.aperture)}`],
    [t('Shutter Speed'), shot?.exposure && t('{time} s', { time: exposureLabel(shot.exposure) })],
  ].flatMap(([name, value]) =>
    typeof name === 'string' && typeof value === 'string' ? [[name, value] as const] : [],
  );
}

/** What is known of a photo, and what the person writes about it. */
export function PhotoInfo({
  session,
  photo,
}: {
  readonly session: PhotosSession;
  readonly photo: LibraryPhoto;
}): React.ReactElement {
  const t = useTranslation();
  const language = useUiLanguage();
  const system = useSystemTimeLocale();
  const { desk } = session;
  const desked = React.useSyncExternalStore(desk.view.subscribe, desk.view.state, desk.view.state);
  const [dating, setDating] = React.useState(false);
  const { id, shot, width, height, fileSize } = photo;
  const note = (patch: NotePatch): void => session.note([id], () => patch);
  const model = shot?.model ?? photo.cameraModel;
  const facts = useCamera(photo);
  const plain = [
    width && height ? `${width} × ${height}` : null,
    fileSize ? formatFileSize(fileSize, language) : null,
    desked.duration > 0 && photo.mediaType === 'video' ? formatDuration(desked.duration) : null,
  ].filter((part) => part !== null);
  return (
    <Box
      role="complementary"
      ariaLabel={t('Info')}
      motion={{
        initial: { opacity: 0, x: 16 },
        animate: { opacity: 1, x: 0 },
        durationMs: 180,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: px(WIDTH),
          margin: insets(10, 10, 10, 0),
          minHeight: px(0),
          flexShrink: 0,
          overflow: 'hidden',
        },
        corners: corners(16, 'superellipse', 1.3),
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: { width: 0.5, style: 'solid', color: colorToken('separator') },
        shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 22, color: colorToken('shadow', 0.16) }],
      }}
    >
      <ScrollView
        shadowSizePx={0}
        style={{ layout: { width: pct(100), flexGrow: 1, minHeight: px(0) } }}
      >
        <Stack key={id} gapPx={12} style={{ layout: { padding: insets(16), width: px(WIDTH) } }}>
          <Stack gapPx={6}>
            <Line
              value={photo.title}
              label={t('Add a Title')}
              onKeep={(title) => note({ title })}
            />
            <Line
              value={photo.caption}
              label={t('Add a Caption')}
              onKeep={(caption) => note({ caption })}
            />
          </Stack>
          <Row align="center" justify="between" gapPx={8}>
            <Stack gapPx={1} style={{ layout: { minWidth: px(0) } }}>
              <Text size={12} weight={600}>
                {formatMoment(system, photo.takenAt, { dateStyle: 'full' })}
              </Text>
              <Text size={12} tone="secondary">
                {formatMoment(system, photo.takenAt, { timeStyle: 'short' })}
              </Text>
            </Stack>
            <Pressable
              ariaLabel={t('Adjust Date and Time')}
              ariaExpanded={dating}
              onActivate={() => setDating(!dating)}
              style={{
                layout: { padding: insets(4, 9), flexShrink: 0 },
                corners: corners(99, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.07)),
              }}
            >
              <Text size={11} weight={600}>
                {t('Adjust')}
              </Text>
            </Pressable>
          </Row>
          {dating && (
            <DateField
              aria-label={t('Date and Time')}
              granularity="minute"
              value={dateOfWall(wallOf(photo.takenAt))}
              onChange={(date) => date && note({ takenAt: momentOf(wallOfDate(date)) })}
            />
          )}
          <Stack
            gapPx={6}
            style={{
              layout: { padding: insets(10, 12) },
              corners: corners(12, 'superellipse', 1.3),
              material: new SolidMaterial(colorToken('textPrimary', 0.05)),
            }}
          >
            <Text size={12} weight={600} style={{ typography: { truncate: true } }}>
              {photo.filename}
            </Text>
            <Text size={11} tone="secondary">
              {plain.join('  ·  ')}
            </Text>
            <Row align="center" gapPx={6}>
              <KgxIcon name="camera" size={13} color={colorToken('textSecondary')} />
              <Text size={11} style={{ typography: { truncate: true } }}>
                {model ?? t('No Camera Information')}
              </Text>
            </Row>
            {shot?.lens !== undefined && (
              <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                {shot.lens}
              </Text>
            )}
            {facts.map(([name, value]) => (
              <Row key={name} justify="between" gapPx={8}>
                <Text size={11} tone="secondary">
                  {name}
                </Text>
                <Text size={11} weight={500} style={{ typography: { tabularNums: true } }}>
                  {value}
                </Text>
              </Row>
            ))}
          </Stack>
          {photo.mediaType === 'image' && <HistogramView histogram={desked.histogram} />}
          <Words
            words={photo.keywords}
            label={t('Add Keywords')}
            onChange={(keywords) => note({ keywords })}
          />
          <Words
            words={photo.people}
            label={t('Add People and Pets')}
            onChange={(people) => note({ people })}
          />
          {shot?.place && <PlacePreview photo={photo} width={INNER} height={130} />}
          {photo.locationLabel !== undefined && (
            <Text size={12} tone="secondary">
              {photo.locationLabel}
            </Text>
          )}
          <Box dataKind="photos-origin">
            <Stack gapPx={3}>
              <Text size={11} weight={700} tone="secondary">
                {photo.refs.length > 1
                  ? t('Stored in Several Places: {count}', { count: photo.refs.length })
                  : t('Stored In')}
              </Text>
              {photo.refs.map((ref) => (
                <Text
                  key={`${ref.source}:${ref.sourceId}`}
                  size={11}
                  tone="secondary"
                  style={{ typography: { truncate: true } }}
                >
                  {ref.localPath ??
                    (ref.source === 'immich'
                      ? 'Immich'
                      : t(ref.source === 'local' ? 'On This Computer' : 'iCloud Photos'))}
                </Text>
              ))}
            </Stack>
          </Box>
          <Row align="center" gapPx={8}>
            <Pressable
              ariaLabel={photo.favorite ? t('Remove from Favorites') : t('Add to Favorites')}
              onActivate={() => session.toggleFavorite(id)}
              style={{
                layout: { padding: insets(5) },
                corners: corners(8, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.07)),
              }}
            >
              <KgxIcon
                icon={photo.favorite ? PHOTO_ICONS.hearted : PHOTO_ICONS.heart}
                size={16}
                color={colorToken('accent')}
              />
            </Pressable>
          </Row>
        </Stack>
        <Box style={{ layout: { height: px(4) } }} />
      </ScrollView>
    </Box>
  );
}
