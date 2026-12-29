/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { Box, Button, KgxIcon, Pressable, Row, Slider, Stack, Text, Toggle } from '@kgx/ui';
import type { ViewerSession, ViewerState } from './session.js';
import { MARKUP_COLORS, type MarkupTool } from './types.js';
import { useTranslation, useLocalize } from '../../locale/i18n.js';

const TOOLS: readonly (readonly [MarkupTool, string, string])[] = [
  ['select', 'Select', 'compass'],
  ['pen', 'Pen', 'pencil'],
  ['highlighter', 'Highlight', 'highlighter'],
  ['text', 'Text', 'compose'],
  ['rect', 'Box', 'app-window'],
  ['ellipse', 'Oval', 'circle'],
  ['line', 'Line', 'minus'],
  ['arrow', 'Arrow', 'arrow-right'],
  ['redact', 'Cover', 'eye-off'],
  ['note', 'Note', 'file'],
  ['signature', 'Sign', 'paintbrush'],
];

/** Markup tools, color/stroke controls, saved signatures, and PDF page manager inside Inspector. */
export function MarkupInspector({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const { markupStyle, signatures, activeSignatureId, selectedMarkupId } = state;
  const items = session.activeMarkup();
  const isPdf = state.kind === 'pdf' && state.pdf !== null;

  return (
    <Stack gapPx={14}>
      <Stack gapPx={6}>
        <Row justify="between" align="center">
          <Text size={11} weight={600} tone="secondary">
            {t('MARKUP TOOLS')}
          </Text>
          <Text size={10} tone="muted">
            {state.markupOpen ? t('Active') : t('Click a tool')}
          </Text>
        </Row>
        <Row wrap gapPx={5}>
          {TOOLS.map(([tool, label, icon]) => {
            const active = state.markupOpen && markupStyle.tool === tool;
            return (
              <Pressable
                key={tool}
                ariaLabel={localize(label)}
                ariaPressed={active}
                onActivate={() =>
                  session.set({
                    markupOpen: true,
                    cropping: false,
                    comparing: false,
                    markupStyle: { ...markupStyle, tool },
                  })
                }
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: px(3),
                    width: px(56),
                    height: px(46),
                    padding: insets(4),
                  },
                  corners: corners(9, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('accent') : colorToken('textPrimary', 0.06),
                  ),
                  states: {
                    hover: {
                      material: new SolidMaterial(
                        active ? colorToken('accent') : colorToken('selectionHighlight'),
                      ),
                    },
                  },
                }}
              >
                <KgxIcon
                  name={icon}
                  size={15}
                  color={active ? colorToken('accentForeground') : colorToken('textPrimary')}
                />
                <Text
                  size={10}
                  weight={active ? 600 : 500}
                  style={{
                    typography: {
                      color: active ? colorToken('accentForeground') : colorToken('textSecondary'),
                    },
                  }}
                >
                  {localize(label)}
                </Text>
              </Pressable>
            );
          })}
        </Row>
      </Stack>

      <Stack gapPx={8}>
        <Text size={11} weight={600} tone="secondary">
          {t('INK & STROKE')}
        </Text>
        <Row gapPx={6} wrap>
          {MARKUP_COLORS.map((hex) => {
            const chosen = markupStyle.color === hex;
            return (
              <Pressable
                key={hex}
                ariaLabel={t('Color: {name}', { name: hex })}
                ariaPressed={chosen}
                onActivate={() => session.setMarkupStyle({ color: hex })}
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: px(24),
                    height: px(24),
                    padding: insets(0),
                  },
                  corners: corners(12, 'round'),
                  material: new SolidMaterial(transparentColor),
                  border: {
                    width: 2,
                    style: 'solid',
                    color: chosen ? colorToken('accent') : transparentColor,
                  },
                }}
              >
                <Box
                  ariaHidden
                  style={{
                    layout: { width: px(16), height: px(16) },
                    corners: corners(8, 'round'),
                    material: new SolidMaterial(rgbaFromHex(hex)),
                    border: { width: 0.75, style: 'solid', color: colorToken('separator') },
                  }}
                />
              </Pressable>
            );
          })}
        </Row>
        <Slider
          label={t('Stroke')}
          valueLabel={`${markupStyle.strokeWidth}px`}
          min={1}
          max={16}
          step={1}
          value={markupStyle.strokeWidth}
          onChange={(strokeWidth) => session.setMarkupStyle({ strokeWidth })}
        />
        <Slider
          label={t('Opacity')}
          valueLabel={`${Math.round(markupStyle.opacity * 100)}%`}
          min={0.15}
          max={1}
          step={0.05}
          value={markupStyle.opacity}
          onChange={(opacity) => session.setMarkupStyle({ opacity })}
        />
        {(markupStyle.tool === 'text' ||
          markupStyle.tool === 'rect' ||
          markupStyle.tool === 'ellipse') && (
          <Toggle
            label={markupStyle.tool === 'text' ? t('Backdrop pill') : t('Fill shape')}
            isOn={markupStyle.filled}
            onIsOnChange={(filled) => session.setMarkupStyle({ filled })}
          />
        )}
        {markupStyle.tool === 'text' && (
          <Slider
            label={t('Text size')}
            valueLabel={`${markupStyle.fontSize}pt`}
            min={10}
            max={44}
            step={1}
            value={markupStyle.fontSize}
            onChange={(fontSize) => session.setMarkupStyle({ fontSize })}
          />
        )}
      </Stack>

      <Stack gapPx={6}>
        <Row justify="between" align="center">
          <Text size={11} weight={600} tone="secondary">
            {t('SIGNATURES')}
          </Text>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => session.set({ signaturePadOpen: true })}
          >
            {t('Draw New…')}
          </Button>
        </Row>
        <Stack gapPx={4}>
          {signatures.map((sig) => {
            const active = sig.id === activeSignatureId;
            return (
              <Pressable
                key={sig.id}
                ariaLabel={t('Use signature {name}', { name: sig.label })}
                ariaPressed={active}
                onActivate={() =>
                  session.set({
                    activeSignatureId: sig.id,
                    markupOpen: true,
                    markupStyle: { ...markupStyle, tool: 'signature' },
                  })
                }
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    justifyContent: 'between',
                    padding: insets(6, 10),
                    width: pct(100),
                  },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : colorToken('textPrimary', 0.05),
                  ),
                  border: {
                    width: active ? 1 : 0,
                    style: 'solid',
                    color: active ? colorToken('accent') : transparentColor,
                  },
                }}
              >
                <Text size={12} weight={active ? 600 : 400}>
                  {sig.label}
                </Text>
                <Text size={10} tone="muted">
                  {t('Click page to stamp')}
                </Text>
              </Pressable>
            );
          })}
        </Stack>
      </Stack>

      {isPdf && state.pdf && (
        <Stack gapPx={6}>
          <Text size={11} weight={600} tone="secondary">
            {t('PDF PAGE {page} OF {count}', {
              page: state.pageIndex + 1,
              count: state.pdf.pages.length,
            })}
          </Text>
          <Row wrap gapPx={6}>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => session.rotatePdfPage(state.pageIndex, -90)}
            >
              {t('Rotate Left')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => session.rotatePdfPage(state.pageIndex, 90)}
            >
              {t('Rotate Right')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => session.insertBlankPage()}>
              {t('+ Blank Page')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => session.duplicatePdfPage()}>
              {t('Duplicate')}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              destructive
              disabled={state.pdf.pages.length <= 1}
              onClick={() => session.deletePdfPage()}
            >
              {t('Delete Page')}
            </Button>
          </Row>
        </Stack>
      )}

      {items.length > 0 && (
        <Stack gapPx={4}>
          <Row justify="between" align="center">
            <Text size={11} weight={600} tone="secondary">
              {t('ANNOTATIONS ({count})', { count: items.length })}
            </Text>
            {selectedMarkupId && (
              <Button size="sm" destructive onClick={() => session.deleteMarkup(selectedMarkupId)}>
                {t('Delete Selected')}
              </Button>
            )}
          </Row>
          {items.map((item, idx) => {
            const selected = item.id === selectedMarkupId;
            return (
              <Row
                key={item.id}
                justify="between"
                align="center"
                style={{
                  layout: { padding: insets(4, 8) },
                  corners: corners(7, 'round'),
                  material: new SolidMaterial(
                    selected ? colorToken('selectionHighlight') : colorToken('textPrimary', 0.04),
                  ),
                }}
              >
                <Pressable
                  ariaLabel={t('Select annotation {number}: {kind}', {
                    kind: localize(item.kind),
                    number: idx + 1,
                  })}
                  onActivate={() =>
                    session.set({
                      selectedMarkupId: item.id,
                      markupOpen: true,
                      markupStyle: { ...markupStyle, tool: 'select' },
                    })
                  }
                  style={{
                    layout: { flexGrow: 1, minWidth: px(0), padding: insets(2, 0) },
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  <Text size={11} style={{ typography: { truncate: true } }}>
                    {idx + 1}. {item.kind.toUpperCase()}
                    {'text' in item && item.text ? ` — ${item.text}` : ''}
                  </Text>
                </Pressable>
                <Pressable
                  ariaLabel={t('Remove annotation {number}', { number: idx + 1 })}
                  onActivate={() => session.deleteMarkup(item.id)}
                  style={{
                    layout: { padding: insets(3) },
                    corners: corners(5),
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  <KgxIcon name="trash" size={12} color={colorToken('textSecondary')} />
                </Pressable>
              </Row>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}

function rgbaFromHex(hex: string) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return rgba(r, g, b);
}
