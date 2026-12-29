/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  Box,
  Button,
  Input,
  Row,
  ScrollView,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  formatFileSize,
  useUiLanguage,
} from '@kgx/ui';
import { fileKindLabel, formatDuration } from '../media/types.js';
import { FiltersAndGrainTab, HistogramView } from './inspector-film.js';
import { MarkupInspector } from './inspector-markup.js';
import type { ViewerSession, ViewerState } from './session.js';
import type { ColorAdjustments, InspectorTab } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

const SLIDER_GROUPS: readonly {
  readonly title: string;
  readonly items: readonly (readonly [keyof ColorAdjustments, string, number, number])[];
}[] = [
  {
    title: 'LIGHT',
    items: [
      ['exposure', 'Exposure', -100, 100],
      ['brightness', 'Brightness', -100, 100],
      ['contrast', 'Contrast', -100, 100],
      ['highlights', 'Highlights', -100, 100],
      ['shadows', 'Shadows', -100, 100],
    ],
  },
  {
    title: 'COLOR',
    items: [
      ['saturation', 'Saturation', -100, 100],
      ['vibrance', 'Vibrance', -100, 100],
      ['warmth', 'Warmth', -100, 100],
      ['tint', 'Tint', -100, 100],
    ],
  },
  {
    title: 'DETAIL',
    items: [
      ['clarity', 'Sharpness', 0, 100],
      ['blur', 'Soft Blur', 0, 18],
    ],
  },
];

function AdjustTab({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const { photoEdit, histogram, cropping } = state;
  return (
    <Stack gapPx={12}>
      <HistogramView histogram={histogram} />
      <Row gapPx={6}>
        <Button size="sm" variant="primary" fullWidth onClick={() => session.autoEnhance()}>
          {t('Auto Enhance')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => session.revertOriginal()}>
          {t('Reset')}
        </Button>
      </Row>

      {SLIDER_GROUPS.map((group) => (
        <Stack key={group.title} gapPx={6}>
          <Text size={10} weight={700} tone="muted">
            {localize(group.title)}
          </Text>
          {group.items.map(([key, label, min, max]) => (
            <Slider
              key={key}
              label={localize(label)}
              valueLabel={`${Math.round(photoEdit.adjustments[key])}`}
              min={min}
              max={max}
              step={1}
              neutralValue={min < 0 ? 0 : undefined}
              value={photoEdit.adjustments[key]}
              onChange={(val) => session.setAdjustment(key, val, false)}
              onChangeEnd={(val) => session.setAdjustment(key, val, true)}
            />
          ))}
        </Stack>
      ))}

      <Stack gapPx={8}>
        <Text size={10} weight={700} tone="muted">
          {t('GEOMETRY & CROP')}
        </Text>
        <Slider
          label={t('Straighten')}
          valueLabel={`${photoEdit.transform.straighten.toFixed(1)}°`}
          min={-45}
          max={45}
          step={0.5}
          neutralValue={0}
          value={photoEdit.transform.straighten}
          onChange={(straighten) =>
            session.updatePhotoEdit(
              (prev) => ({ ...prev, transform: { ...prev.transform, straighten } }),
              'straighten',
            )
          }
          onChangeEnd={() => session.settle()}
        />
        <Row wrap gapPx={6}>
          <Button size="sm" variant="secondary" onClick={() => session.rotate(-90)}>
            {t('Rotate L')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => session.rotate(90)}>
            {t('Rotate R')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => session.flip('h')}>
            {t('Flip H')}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => session.flip('v')}>
            {t('Flip V')}
          </Button>
        </Row>
        <Row gapPx={6}>
          <Button
            size="sm"
            variant={cropping ? 'primary' : 'secondary'}
            fullWidth
            onClick={() => session.crop(!cropping)}
          >
            {cropping ? t('Cancel Crop') : t('Crop Image')}
          </Button>
          {cropping && (
            <Button size="sm" variant="primary" onClick={() => session.applyCrop()}>
              {t('Apply')}
            </Button>
          )}
        </Row>
      </Stack>
    </Stack>
  );
}

function InfoTab({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}) {
  const localize = useLocalize();
  const t = useTranslation();
  const language = useUiLanguage();
  const rows: (readonly [string, string])[] = [
    ['Name', state.name],
    ['Kind', localize(fileKindLabel(state.name))],
    ['Size', formatFileSize(state.size, language)],
    ...(state.bitmap
      ? [
          [
            'Dimensions',
            t('{size} px', {
              size: `${(state.bitmap.whole ?? state.bitmap).width} × ${(state.bitmap.whole ?? state.bitmap).height}`,
            }),
          ] as const,
        ]
      : []),
    ...(state.clip
      ? [
          [
            'Resolution',
            `${state.clip.width} × ${state.clip.height} · ${t('{count} fps', { count: state.clip.fps })}`,
          ] as const,
          ['Duration', formatDuration(state.clip.duration)] as const,
        ]
      : state.kind === 'video' && state.duration > 0
        ? [['Duration', formatDuration(state.duration)] as const]
        : []),
    ...(state.pdf ? [['Pages', `${state.pdf.pages.length}`] as const] : []),
    ...(state.activeId ? [['Location', state.activeId] as const] : []),
  ];

  return (
    <Stack gapPx={14}>
      <Stack gapPx={2}>
        <Text size={10} weight={700} tone="muted">
          {t('DOCUMENT DETAILS')}
        </Text>
        {rows.map(([label, value]) => (
          <Row
            key={label}
            justify="between"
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
            <Text size={11} tone="secondary">
              {localize(label)}
            </Text>
            <Text
              size={11}
              weight={500}
              style={{ layout: { maxWidth: px(160) }, typography: { truncate: true } }}
            >
              {value}
            </Text>
          </Row>
        ))}
      </Stack>

      {state.pdf && (
        <Stack gapPx={8}>
          <Text size={10} weight={700} tone="muted">
            {t('PDF METADATA (EDITABLE)')}
          </Text>
          <Input
            aria-label={t('PDF Title')}
            placeholder={t('Document Title')}
            value={state.pdf.title}
            onChange={(title) => session.updatePdfInfo({ title })}
          />
          <Input
            aria-label={t('PDF Author')}
            placeholder={t('Author')}
            value={state.pdf.author}
            onChange={(author) => session.updatePdfInfo({ author })}
          />
          <Input
            aria-label={t('PDF Subject')}
            placeholder={t('Subject')}
            value={state.pdf.subject}
            onChange={(subject) => session.updatePdfInfo({ subject })}
          />
        </Stack>
      )}
    </Stack>
  );
}

/** Animated right-hand Studio Inspector panel for Filters, Film Grain, Color Adjust, Markup & Info. */
export function ViewerInspector({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const t = useTranslation();
  const isPdf = state.kind === 'pdf';
  const isMedia = state.kind === 'image' || state.kind === 'video';
  const tabs: readonly { readonly value: InspectorTab; readonly label: string }[] = isPdf
    ? [
        { value: 'markup', label: t('Markup') },
        { value: 'info', label: t('Info') },
      ]
    : isMedia
      ? [
          { value: 'filters', label: t('Film') },
          { value: 'adjust', label: t('Adjust') },
          ...(state.kind === 'image' ? [{ value: 'markup' as const, label: t('Markup') }] : []),
          { value: 'info', label: t('Info') },
        ]
      : [{ value: 'info', label: t('Info') }];

  const activeTab: InspectorTab = tabs.some((t) => t.value === state.inspectorTab)
    ? state.inspectorTab
    : (tabs[0]?.value ?? 'info');

  return (
    <Box
      dataKind="viewer-inspector"
      motion={{
        initial: { opacity: 0, x: 24 },
        animate: { opacity: 1, x: 0 },
        durationMs: 210,
        ease: [0.22, 1, 0.36, 1],
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: px(274),
          height: pct(100),
          minHeight: px(0),
          flexShrink: 0,
        },
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { left: { width: 1, color: colorToken('separator') } },
        },
      }}
    >
      <Box
        style={{
          layout: { padding: insets(8, 12), flexShrink: 0 },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 1, color: colorToken('separator') } },
          },
        }}
      >
        <SegmentedControl<InspectorTab>
          even
          size="sm"
          aria-label={t('Inspector sections')}
          items={tabs}
          value={activeTab}
          onChange={(inspectorTab) => session.set({ inspectorTab })}
        />
      </Box>
      <ScrollView
        ariaLabel={t('Inspector panel')}
        style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
        shadowSizePx={0}
      >
        <Box style={{ layout: { padding: insets(12, 14, 24, 14) } }}>
          {activeTab === 'filters' && <FiltersAndGrainTab session={session} state={state} />}
          {activeTab === 'adjust' && <AdjustTab session={session} state={state} />}
          {activeTab === 'markup' && <MarkupInspector session={session} state={state} />}
          {activeTab === 'info' && <InfoTab session={session} state={state} />}
        </Box>
      </ScrollView>
    </Box>
  );
}
