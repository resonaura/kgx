/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Button,
  formatFileSize,
  Input,
  KgxIcon,
  Pressable,
  Row,
  Stack,
  Text,
  useUiLanguage,
} from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { takesKeywords, tidyKeywords } from '../../media/keywords.js';
import { exposureLabel, type Shot } from '../../media/shot.js';
import { fileKindLabel, formatDuration } from '../../media/types.js';
import type { ViewerSession, ViewerState } from '../session.js';

type Line = readonly [label: string, value: string | undefined];
interface PanelProps {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}

function Section({
  title,
  lines = [],
  children,
}: {
  readonly title: string;
  readonly lines?: readonly Line[];
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const localize = useLocalize();
  return (
    <Stack gapPx={2}>
      <Text size={11} weight={700} tone="secondary">
        {localize(title)}
      </Text>
      {lines.map(
        ([label, value]) =>
          value !== undefined && (
            <Row
              key={label}
              justify="between"
              align="center"
              gapPx={8}
              style={{
                layout: { minHeight: px(26), padding: insets(2, 0) },
                border: {
                  width: 0,
                  style: 'solid',
                  color: transparentColor,
                  sides: { bottom: { width: 0.5, color: colorToken('separator') } },
                },
              }}
            >
              <Text size={11} tone="secondary" style={{ layout: { flexShrink: 0 } }}>
                {localize(label)}
              </Text>
              <Text
                size={11}
                weight={500}
                style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}
              >
                {value}
              </Text>
            </Row>
          ),
      )}
      {children}
    </Stack>
  );
}

function useCameraLines(shot: Shot | null): readonly Line[] {
  const t = useTranslation();
  const language = useUiLanguage();
  if (!shot) return [];
  const { taken, exposure, focal, focal35, aperture, bias, place, altitude, flash } = shot;
  const number = (value: number, digits: number): string =>
    new Intl.NumberFormat(language.locale, { maximumFractionDigits: digits }).format(value);
  const when = taken === undefined ? null : new Date(taken);
  return [
    ['Make', shot.make],
    ['Model', shot.model],
    ['Lens', shot.lens],
    [
      'Taken',
      when && !Number.isNaN(when.getTime())
        ? new Intl.DateTimeFormat(language.locale, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(when)
        : undefined,
    ],
    ['Exposure', exposure && t('{time} s', { time: exposureLabel(exposure) })],
    ['Aperture', aperture && `ƒ/${number(aperture, 1)}`],
    ['ISO', shot.iso?.toString()],
    [
      'Focal Length',
      focal &&
        [focal, ...(focal35 && focal35 !== focal ? [focal35] : [])]
          .map((length) => t('{length} mm', { length: number(length, 1) }))
          .join(' / '),
    ],
    ['Exposure Bias', bias === undefined ? undefined : `${number(bias, 1)} EV`],
    ['Flash', flash === undefined ? undefined : flash ? t('Fired') : t('Did not fire')],
    ['Coordinates', place && `${number(place.latitude, 5)}, ${number(place.longitude, 5)}`],
    [
      'Altitude',
      altitude === undefined ? undefined : t('{height} m', { height: number(altitude, 0) }),
    ],
    ['Artist', shot.artist],
    ['Copyright', shot.copyright],
    ['Software', shot.software],
  ].map(([label, value]) => [String(label), value ? String(value) : undefined] as const);
}

function Keywords({ session, state }: PanelProps): React.ReactElement | null {
  const t = useTranslation();
  const [text, setText] = React.useState('');
  const { pdf, about, photoEdit } = state;
  const words = pdf
    ? tidyKeywords((pdf.keywords ?? '').split(/[,;]/))
    : (photoEdit.keywords ?? about.keywords);
  const open = pdf ? !pdf.file?.encrypted : takesKeywords(state.name);
  if (!open && words.length === 0) return null;
  const add = (): void => {
    const next = tidyKeywords([...words, ...text.split(/[,;]/)]);
    setText('');
    if (next.length > words.length) session.setKeywords(next);
  };
  return (
    <Section title="Keywords">
      <Row wrap gapPx={4} style={{ layout: { padding: insets(4, 0) } }}>
        {words.map((word) => (
          <Row
            key={word}
            align="center"
            gapPx={2}
            style={{
              layout: { padding: insets(2, 4, 2, 9), maxWidth: px(230) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(colorToken('textPrimary', 0.08)),
            }}
          >
            <Text size={11} style={{ layout: { minWidth: px(0) }, typography: { truncate: true } }}>
              {word}
            </Text>
            {open && (
              <Pressable
                ariaLabel={t('Remove {name}', { name: word })}
                onActivate={() => session.setKeywords(words.filter((other) => other !== word))}
                style={{
                  layout: { padding: insets(3) },
                  corners: corners(99, 'round'),
                  material: new SolidMaterial(transparentColor),
                }}
              >
                <KgxIcon name="close" size={9} color={colorToken('textSecondary')} />
              </Pressable>
            )}
          </Row>
        ))}
      </Row>
      {open && (
        <Input
          aria-label={t('Add a keyword')}
          placeholder={t('Add a keyword')}
          value={text}
          onChange={setText}
          onSubmit={add}
          onBlur={add}
        />
      )}
    </Section>
  );
}

function Protection({ session, state }: PanelProps): React.ReactElement {
  const t = useTranslation();
  const readOnly = state.pdf?.file?.encrypted === true;
  const locked = state.password !== null;
  return (
    <Section
      title="Protection"
      lines={[
        ['Password', locked ? t('Required to open') : readOnly ? undefined : t('None')],
        ['Encryption', locked ? 'AES-256' : undefined],
        ['Changes', readOnly ? t('Not allowed') : t('Allowed')],
      ]}
    >
      <Row gapPx={6} style={{ layout: { padding: insets(6, 0, 0, 0) } }}>
        {locked ? (
          <Button size="sm" onClick={() => session.dropPassword()}>
            {t('Remove Password')}
          </Button>
        ) : (
          !readOnly && (
            <Button size="sm" onClick={() => void session.exportDocument('pdf')}>
              {t('Export with a Password…')}
            </Button>
          )
        )}
      </Row>
    </Section>
  );
}

/** What is known of a document: the file, the camera, its keywords, and who may open it. */
export function InfoTab({ session, state }: PanelProps): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const language = useUiLanguage();
  const { bitmap, clip, pdf, modified } = state;
  const whole = bitmap?.whole ?? bitmap;
  const camera = useCameraLines(state.about.shot);
  const length = clip?.duration ?? (state.kind === 'video' ? state.duration : 0);
  const general: readonly Line[] = [
    ['Name', state.name],
    ['Kind', localize(fileKindLabel(state.name))],
    ['Size', formatFileSize(state.size, language)],
    [
      'Dimensions',
      whole ? t('{size} px', { size: `${whole.width} × ${whole.height}` }) : undefined,
    ],
    [
      'Resolution',
      clip
        ? `${clip.width} × ${clip.height} · ${t('{count} fps', { count: clip.fps })}`
        : undefined,
    ],
    ['Duration', length > 0 ? formatDuration(length) : undefined],
    ['Pages', pdf?.pages.length.toString()],
    [
      'Modified',
      modified === undefined
        ? undefined
        : new Intl.DateTimeFormat(language.locale, {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(modified),
    ],
    ['Location', state.folder || (state.activeId ?? undefined)],
  ];
  return (
    <Stack gapPx={16}>
      <Section title="General" lines={general} />
      {pdf && !pdf.file?.encrypted && (
        <Section title="Document">
          <Stack gapPx={6} style={{ layout: { padding: insets(4, 0) } }}>
            <Input
              aria-label={t('PDF Title')}
              placeholder={t('Document Title')}
              value={pdf.title}
              onChange={(title) => session.updatePdfInfo({ title })}
            />
            <Input
              aria-label={t('PDF Author')}
              placeholder={t('Author')}
              value={pdf.author}
              onChange={(author) => session.updatePdfInfo({ author })}
            />
            <Input
              aria-label={t('PDF Subject')}
              placeholder={t('Subject')}
              value={pdf.subject}
              onChange={(subject) => session.updatePdfInfo({ subject })}
            />
          </Stack>
        </Section>
      )}
      {camera.some(([, value]) => value !== undefined) && <Section title="Camera" lines={camera} />}
      {(pdf || state.kind === 'image') && <Keywords session={session} state={state} />}
      {pdf && <Protection session={session} state={state} />}
    </Stack>
  );
}
