/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import {
  Box,
  Button,
  KgxPopover,
  Pressable,
  ScrollView,
  Select,
  Slider,
  Spinner,
  Switch,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';
import { column, Tool, Tools } from '../../tools.js';
import { SIGNS } from '../icons.js';
import { FACES, RATES, SIZES, SPACINGS, type ReaderFace } from '../model/keep.js';
import { PAPERS, sheetOf, type Paper } from '../model/palette.js';
import { FACE_NAMES, PAPER_NAMES } from '../names.js';
import type { MagnifierSession } from '../session.js';
import { useKept, useReader } from './hooks.js';

const FAMILIES: Readonly<Record<ReaderFace, NonNullable<UiStyleSpec['typography']>>> = {
  sans: {},
  serif: { fontFamilyName: 'Georgia, "Source Serif 4", "Noto Serif", serif' },
  rounded: { fontFamilyName: 'ui-rounded, Nunito, "SF Pro Rounded", sans-serif' },
  mono: { fontFamily: 'mono' },
};
/** Lines longer than this are hard to follow. */
const WIDEST = 760;
const AUTOMATIC = '';

function Line({
  name,
  children,
}: {
  readonly name: string;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          gap: px(12),
          width: pct(100),
        },
      }}
    >
      <Text size={13}>{name}</Text>
      {children}
    </Box>
  );
}

function Look({ session }: { readonly session: MagnifierSession }): React.ReactElement {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const { reading } = useKept(session);
  const { speech } = session.host;
  const voices = React.useSyncExternalStore(
    speech?.subscribe ?? (() => () => undefined),
    () => speech?.state().voices,
    () => speech?.state().voices,
  );
  const [tongue = ''] = session.reader.language.split('-');
  const fitting = (voices ?? []).filter(({ language }) =>
    language.toLowerCase().startsWith(tongue),
  );
  const chosen = reading.voices[tongue];
  return (
    <Box style={{ layout: { ...column.layout, gap: px(14), width: px(270), padding: insets(14) } }}>
      <Line name={t('Font')}>
        <Select<ReaderFace>
          size="sm"
          aria-label={t('Font')}
          value={reading.face}
          items={FACES.map((value) => ({ value, label: t(FACE_NAMES[value]) }))}
          onChange={(face) => session.preferReading({ face })}
        />
      </Line>
      <Slider
        size="sm"
        label={t('Size')}
        valueLabel={String(reading.size)}
        min={SIZES.least}
        max={SIZES.most}
        step={1}
        value={reading.size}
        onChange={(size) => session.preferReading({ size })}
      />
      <Slider
        size="sm"
        label={t('Line Spacing')}
        valueLabel={reading.spacing.toFixed(1)}
        min={SPACINGS.least}
        max={SPACINGS.most}
        step={0.1}
        value={reading.spacing}
        onChange={(spacing) => session.preferReading({ spacing })}
      />
      <Line name={t('Bold Text')}>
        <Switch
          size="sm"
          aria-label={t('Bold Text')}
          checked={reading.bold}
          onChange={(bold) => session.preferReading({ bold })}
        />
      </Line>
      <Box
        role="group"
        ariaLabel={t('Theme')}
        style={{ layout: { display: 'flex', direction: 'row', justifyContent: 'between' } }}
      >
        {PAPERS.map((paper: Paper) => {
          const { ground, ink } = sheetOf(paper, theme);
          const on = reading.paper === paper;
          return (
            <Pressable
              key={paper}
              ariaLabel={t(PAPER_NAMES[paper])}
              title={t(PAPER_NAMES[paper])}
              ariaPressed={on}
              onActivate={() => session.preferReading({ paper })}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: px(30),
                  height: px(30),
                },
                corners: corners(15, 'round'),
                material: new SolidMaterial(ground),
                border: { width: on ? 2 : 1, color: colorToken(on ? 'accent' : 'border') },
              }}
            >
              <Text size={13} weight={600} style={{ typography: { color: ink } }}>
                A
              </Text>
            </Pressable>
          );
        })}
      </Box>
      {speech && (
        <>
          <Line name={t('Voice')}>
            <Select<string>
              size="sm"
              aria-label={t('Voice')}
              value={fitting.some(({ id }) => id === chosen) ? (chosen ?? AUTOMATIC) : AUTOMATIC}
              items={[
                { value: AUTOMATIC, label: t('System Voice') },
                ...fitting.map(({ id, name }) => ({ value: id, label: name })),
              ]}
              onChange={(voice) =>
                session.preferReading({ voices: { ...reading.voices, [tongue]: voice } })
              }
            />
          </Line>
          <Slider
            size="sm"
            label={t('Speaking Rate')}
            valueLabel={`${reading.rate.toFixed(1)}×`}
            min={RATES.least}
            max={RATES.most}
            step={0.1}
            value={reading.rate}
            onChange={(rate) => session.preferReading({ rate })}
          />
        </>
      )}
    </Box>
  );
}

/** The text of a picture as a page to read, without anything around it. */
export function ReaderPage({
  session,
  width,
}: {
  readonly session: MagnifierSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const { reading } = useKept(session);
  const { phase, paragraphs, spoken, trouble } = useReader(session);
  const [open, setOpen] = React.useState(false);
  const { ground, ink } = sheetOf(reading.paper, theme);
  const { speech } = session.host;
  const empty = phase === 'open' && paragraphs.length === 0;
  const letters = (large: boolean): UiStyleSpec => ({
    layout: { flexShrink: 0, width: pct(100) },
    typography: {
      ...FAMILIES[reading.face],
      color: ink,
      lineHeight: large ? Math.min(1.35, reading.spacing) : reading.spacing,
    },
  });
  return (
    <Box
      dataKind="magnifier-reader"
      style={{
        layout: {
          ...column.layout,
          position: 'absolute',
          inset: { left: px(0), right: px(0), top: px(0), bottom: px(0) },
          overflow: 'hidden',
        },
        material: new SolidMaterial(ground),
      }}
    >
      {phase === 'reading' ? (
        <Box
          style={{
            layout: {
              ...column.layout,
              alignItems: 'center',
              justifyContent: 'center',
              gap: px(12),
              flexGrow: 1,
            },
          }}
        >
          <Spinner size="md" />
          <Text size={13} style={{ typography: { color: ink } }}>
            {t('Looking for text…')}
          </Text>
        </Box>
      ) : (
        <ScrollView style={{ layout: { width: pct(100), flexGrow: 1, height: px(0) } }}>
          <Box
            style={{
              layout: {
                ...column.layout,
                gap: px(reading.size * 0.8),
                width: px(Math.min(WIDEST, width)),
                padding: insets(28, 32, 90, 32),
                margin: insets(0, Math.max(0, (width - WIDEST) / 2)),
              },
            }}
          >
            {trouble !== null && (
              <Text size={13} tone="critical" role="alert">
                {phraseWords(trouble, t)}
              </Text>
            )}
            {empty && trouble === null && (
              <Text size={reading.size} style={letters(false)}>
                {t('No text was found. Come nearer to it, or hold the picture still.')}
              </Text>
            )}
            {paragraphs.map(({ text, heading }, at) => {
              const now = spoken?.paragraph === at ? spoken : null;
              const size = heading ? Math.round(reading.size * 1.4) : reading.size;
              return (
                <Pressable
                  key={at}
                  ariaLabel={text}
                  disabled={!speech}
                  onActivate={() => void session.reader.aloud(at)}
                  style={{ layout: { display: 'flex', direction: 'column', flexShrink: 0 } }}
                >
                  <Text
                    size={size}
                    weight={heading || reading.bold ? 700 : 400}
                    style={letters(heading)}
                  >
                    {now ? (
                      <>
                        {text.slice(0, now.from)}
                        <Text
                          size={size}
                          weight={heading || reading.bold ? 700 : 400}
                          style={{
                            typography: { ...FAMILIES[reading.face], color: ground },
                            material: new SolidMaterial(ink),
                          }}
                        >
                          {text.slice(now.from, now.to)}
                        </Text>
                        {text.slice(now.to)}
                      </>
                    ) : (
                      text
                    )}
                  </Text>
                </Pressable>
              );
            })}
          </Box>
        </ScrollView>
      )}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), right: px(0), bottom: px(18) },
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: px(10),
          },
          pointerEvents: 'none',
        }}
      >
        <Box
          style={{
            layout: { display: 'flex', direction: 'row', gap: px(10) },
            pointerEvents: 'auto',
          }}
        >
          <Tools>
            <Tool
              label={t(spoken ? 'Stop Reading' : 'Read Aloud')}
              icon={spoken ? 'square' : SIGNS.aloud}
              on={spoken !== null}
              action={
                speech && paragraphs.length > 0
                  ? () => (spoken ? session.reader.hush() : void session.reader.aloud())
                  : undefined
              }
            />
            <Tool
              label={t('Copy Text')}
              icon="copy"
              action={
                paragraphs.length > 0 ? () => session.host.copy(session.reader.text) : undefined
              }
            />
            <KgxPopover
              open={open}
              onOpenChange={setOpen}
              placement="top"
              trigger={
                <Tool
                  label={t('Reader Settings')}
                  icon={SIGNS.letters}
                  on={open}
                  action={() => setOpen(!open)}
                />
              }
            >
              <Look session={session} />
            </KgxPopover>
          </Tools>
          <Button size="sm" onPress={() => session.reader.close()}>
            {t('Done')}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}
