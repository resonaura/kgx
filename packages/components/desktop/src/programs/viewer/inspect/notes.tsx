/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { KgxIcon, Pressable, Row, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import type { MarkupItem, TextMark } from '../pdf/types.js';
import type { ViewerSession, ViewerState } from '../session.js';

const NAMES: Readonly<Record<MarkupItem['kind'], string>> = {
  pen: 'Drawing',
  highlighter: 'Highlight',
  rect: 'Rectangle',
  ellipse: 'Oval',
  redact: 'Redaction',
  callout: 'Speech Bubble',
  loupe: 'Loupe',
  line: 'Line',
  arrow: 'Arrow',
  mark: 'Highlight',
  text: 'Text',
  note: 'Note',
  signature: 'Signature',
};

const MARKS: Readonly<Record<TextMark, string>> = {
  highlight: 'Highlight',
  underline: 'Underline',
  strike: 'Strikethrough',
};

/** Everything that was drawn or written on a picture, or on all the pages of a document. */
export function NotesTab({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const pages = state.pdf
    ? state.pdf.pages.map(({ markup }, index) => ({ index, markup }))
    : [{ index: 0, markup: state.photoEdit.markup }];
  const marked = pages.filter(({ markup }) => markup.length > 0);
  if (marked.length === 0)
    return (
      <Stack align="center" style={{ layout: { padding: insets(48, 12) } }}>
        <Text size={12} tone="secondary">
          {t('No annotations')}
        </Text>
      </Stack>
    );
  const show = (page: number, id: string): void => {
    if (state.pdf && page !== state.pageIndex) session.goPage(page);
    session.set({
      selectedMarkupId: id,
      ...(state.pdf ? {} : { markupOpen: true }),
      pick: null,
      markupStyle: { ...state.markupStyle, tool: 'select' },
    });
  };
  return (
    <Stack gapPx={12}>
      {marked.map(({ index, markup }) => (
        <Stack key={index} gapPx={3}>
          {state.pdf && (
            <Text size={10} weight={700} tone="muted">
              {t('Page {page}', { page: index + 1 })}
            </Text>
          )}
          {markup.map((item, at) => {
            const kind = localize(item.kind === 'mark' ? MARKS[item.style] : NAMES[item.kind]);
            const note = item.kind === 'mark' ? item.note : undefined;
            const written = item.kind === 'mark' || item.kind === 'note' || item.kind === 'text';
            const selected = item.id === state.selectedMarkupId;
            const words = 'text' in item ? item.text.replace(/\s+/g, ' ').trim() : '';
            return (
              <Row
                key={item.id}
                justify="between"
                align="center"
                gapPx={6}
                style={{
                  layout: { padding: insets(4, 8) },
                  corners: corners(7, 'round'),
                  material: new SolidMaterial(
                    selected ? colorToken('selectionHighlight') : transparentColor,
                  ),
                }}
              >
                <Pressable
                  ariaLabel={t('Select annotation {number}: {kind}', { kind, number: at + 1 })}
                  ariaPressed={selected}
                  onActivate={() => show(index, item.id)}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'column',
                      flexGrow: 1,
                      minWidth: px(0),
                      padding: insets(2, 0),
                    },
                    material: new SolidMaterial(transparentColor),
                  }}
                >
                  <Text size={12} weight={500}>
                    {kind}
                  </Text>
                  {words !== '' && (
                    <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                      {words}
                    </Text>
                  )}
                  {note && <Text size={11}>{note}</Text>}
                </Pressable>
                {written && (
                  <Pressable
                    ariaLabel={t('Edit note {number}', { number: at + 1 })}
                    onActivate={() => {
                      show(index, item.id);
                      session.editNote(item.id);
                    }}
                    style={{
                      layout: { padding: insets(3) },
                      corners: corners(5),
                      material: new SolidMaterial(transparentColor),
                    }}
                  >
                    <KgxIcon name="pencil" size={12} color={colorToken('textSecondary')} />
                  </Pressable>
                )}
                <Pressable
                  ariaLabel={t('Remove annotation {number}', { number: at + 1 })}
                  onActivate={() => {
                    if (state.pdf && index !== state.pageIndex) session.goPage(index);
                    session.deleteMarkup(item.id);
                  }}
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
      ))}
    </Stack>
  );
}
