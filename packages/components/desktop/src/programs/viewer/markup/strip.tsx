/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, px, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Button,
  KgxIcon,
  Row,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  Toggle,
  type MenuEntry,
} from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { isPickTool } from '../select/tools.js';
import type { ViewerSession, ViewerState } from '../session.js';
import { ViewerPill, ViewerTool } from '../tool.js';
import type { MarkupFont, MarkupTool } from '../types.js';
import { MARKUP_ICONS } from './icons.js';
import { InkButton } from './palette.js';

type Named = readonly (readonly [MarkupTool & keyof typeof MARKUP_ICONS, string])[];

const PICKS: Named = [
  ['choose-rect', 'Rectangular Selection'],
  ['choose-oval', 'Elliptical Selection'],
  ['lasso', 'Lasso Selection'],
  ['smart-lasso', 'Smart Lasso'],
];
const SHAPES: Named = [
  ['line', 'Line'],
  ['arrow', 'Arrow'],
  ['rect', 'Rectangle'],
  ['ellipse', 'Oval'],
  ['callout', 'Speech Bubble'],
  ['loupe', 'Loupe'],
];
const WIDTHS = [1, 2, 3, 4, 6, 8, 12, 16] as const;
const FONTS: readonly (readonly [MarkupFont, string])[] = [
  ['sans', 'Sans Serif'],
  ['serif', 'Serif'],
  ['mono', 'Monospaced'],
];

/** A tool that opens a list. The sign shows the one that was used last. */
function Choice({
  label,
  icon,
  on,
  items,
}: {
  readonly label: string;
  readonly icon: keyof typeof MARKUP_ICONS;
  readonly on?: boolean;
  readonly items: readonly MenuEntry[];
}): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      items={items}
      align="start"
      aria-label={label}
      trigger={
        <ViewerTool
          label={label}
          icon={MARKUP_ICONS[icon]}
          on={on === true || open}
          more
          onPress={() => setOpen(!open)}
        />
      }
    />
  );
}

/** The tools of markup under the toolbar: choose, draw, write, sign, and how all of it looks. */
export function MarkupStrip({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { markupStyle, kind, signatures, activeSignatureId } = state;
  const { tool } = markupStyle;
  const isImage = kind === 'image';
  const [pickTool, setPickTool] = React.useState<Named[number][0]>('choose-rect');
  const [shape, setShape] = React.useState<Named[number][0]>('rect');
  const take = (next: MarkupTool): void =>
    session.set({
      cropping: false,
      comparing: false,
      selectedMarkupId: null,
      ...(isPickTool(next) ? {} : { pick: null }),
      markupStyle: { ...markupStyle, tool: next },
    });
  const listed = (tools: Named, remember: (one: Named[number][0]) => void): MenuEntry[] =>
    tools.map(([id, label]) => ({
      label: localize(label),
      icon: <KgxIcon icon={MARKUP_ICONS[id]} size={16} />,
      checked: tool === id,
      onSelect: () => {
        remember(id);
        take(id);
      },
    }));
  const single = (id: MarkupTool & keyof typeof MARKUP_ICONS, label: string) => (
    <ViewerTool
      label={label}
      icon={MARKUP_ICONS[id]}
      on={tool === id}
      onPress={() => take(tool === id ? 'select' : id)}
    />
  );
  const signs: readonly MenuEntry[] = [
    ...signatures.map(({ id, label }): MenuEntry => ({
      label,
      checked: id === activeSignatureId,
      icon: <KgxIcon icon={MARKUP_ICONS.signature} size={16} />,
      onSelect: () => {
        session.set({ activeSignatureId: id });
        take('signature');
      },
    })),
    ...(signatures.length > 0 ? ['separator' as const] : []),
    { label: t('Create Signature…'), onSelect: () => session.set({ signaturePadOpen: true }) },
    ...(signatures.length > 0
      ? [
          {
            label: t('Delete Signature'),
            destructive: true,
            onSelect: () => session.dropSignature(activeSignatureId),
          },
        ]
      : []),
  ];
  const letters: MenuEntry = {
    type: 'custom',
    render: () => (
      <Stack gapPx={10} style={{ layout: { width: px(236), padding: insets(8) } }}>
        <SegmentedControl<MarkupFont>
          even
          size="sm"
          aria-label={t('Font')}
          items={FONTS.map(([value, label]) => ({ value, label: localize(label) }))}
          value={markupStyle.font}
          onChange={(font) => session.setMarkupStyle({ font })}
        />
        <Slider
          label={t('Text size')}
          valueLabel={String(markupStyle.fontSize)}
          min={8}
          max={96}
          step={1}
          value={markupStyle.fontSize}
          onChange={(fontSize) => session.setMarkupStyle({ fontSize })}
          onChangeEnd={() => session.settle()}
        />
        <SegmentedControl<'left' | 'center' | 'right'>
          even
          size="sm"
          aria-label={t('Alignment')}
          items={[
            { value: 'left', label: t('Left') },
            { value: 'center', label: t('Center') },
            { value: 'right', label: t('Right') },
          ]}
          value={markupStyle.align}
          onChange={(align) => session.setMarkupStyle({ align })}
        />
        <Toggle
          label={t('Bold')}
          isOn={markupStyle.bold}
          onIsOnChange={(bold) => session.setMarkupStyle({ bold })}
        />
        <Toggle
          label={t('Italic')}
          isOn={markupStyle.italic}
          onIsOnChange={(italic) => session.setMarkupStyle({ italic })}
        />
      </Stack>
    ),
  };
  return (
    <Row
      role="toolbar"
      ariaLabel={t('Markup Toolbar')}
      dataKind="markup-strip"
      gapPx={8}
      align="center"
      wrap
      motion={{ initial: { opacity: 0, y: -8 }, animate: { opacity: 1, y: 0 }, durationMs: 160 }}
      style={{
        layout: { padding: insets(6, 12), flexShrink: 0 },
        border: {
          width: 0,
          style: 'solid',
          color: transparentColor,
          sides: { bottom: { width: 1, color: colorToken('separator') } },
        },
      }}
    >
      <ViewerPill>
        <ViewerTool
          label={t('Select')}
          icon={MARKUP_ICONS.select}
          on={tool === 'select'}
          onPress={() => take('select')}
        />
        {isImage && (
          <Choice
            label={t('Selection Tools')}
            icon={pickTool}
            on={isPickTool(tool) && tool !== 'alpha'}
            items={listed(PICKS, setPickTool)}
          />
        )}
        {isImage && single('alpha', t('Instant Alpha'))}
      </ViewerPill>
      <ViewerPill>
        {single('sketch', t('Sketch'))}
        {single('pen', t('Draw'))}
        <Choice
          label={t('Shapes')}
          icon={shape}
          on={SHAPES.some(([id]) => id === tool)}
          // A page of a document is made of words and lines, which a loupe cannot repeat.
          items={listed(isImage ? SHAPES : SHAPES.slice(0, -1), setShape)}
        />
        {single('text', t('Text'))}
        {single('highlighter', t('Highlight'))}
        {single('redact', t('Redact'))}
        {single('note', t('Note'))}
        <Choice label={t('Sign')} icon="signature" on={tool === 'signature'} items={signs} />
      </ViewerPill>
      {isImage && (
        <ViewerPill>
          <ViewerTool
            label={t('Adjust Color')}
            icon="sliders"
            on={state.colorHud}
            onPress={() => session.set({ colorHud: !state.colorHud })}
          />
          <ViewerTool
            label={t('Adjust Size…')}
            icon={MARKUP_ICONS.size}
            onPress={() => session.set({ sizeSheet: true })}
          />
          <ViewerTool
            label={t('Crop')}
            icon={MARKUP_ICONS.crop}
            on={state.cropping}
            onPress={() => (state.pick ? session.cropToPick() : session.crop(!state.cropping))}
          />
        </ViewerPill>
      )}
      <ViewerPill>
        <Choice
          label={t('Line Width')}
          icon="width"
          items={WIDTHS.map((strokeWidth) => ({
            label: t('{size} px', { size: strokeWidth }),
            checked: markupStyle.strokeWidth === strokeWidth,
            onSelect: () => session.setMarkupStyle({ strokeWidth }),
          }))}
        />
        <InkButton
          label={t('Line Color')}
          value={markupStyle.color}
          onChange={(color) => color !== null && session.setMarkupStyle({ color })}
        />
        <InkButton
          label={t('Fill Color')}
          none
          value={markupStyle.fill}
          onChange={(fill) => session.setMarkupStyle({ fill })}
        />
        <Choice label={t('Text Style')} icon="letters" items={[letters]} />
      </ViewerPill>
      {state.cropping && (
        <Row gapPx={6} align="center">
          <Button size="sm" onClick={() => session.crop(false)}>
            {t('Cancel')}
          </Button>
          <Button size="sm" variant="primary" onClick={() => session.applyCrop()}>
            {t('Apply')}
          </Button>
        </Row>
      )}
      {state.pick && !state.pick.loose && (
        <Row gapPx={6} align="center">
          <Text size={11} tone="secondary">
            {t('Press Delete to remove what is selected.')}
          </Text>
          <Button size="sm" onClick={() => session.invertPick()}>
            {t('Invert Selection')}
          </Button>
        </Row>
      )}
    </Row>
  );
}
