/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  parseColorInput,
  pct,
  px,
  rgba,
  SolidMaterial,
} from '@kgx/ir';
import { plainText } from '@kgx/shell';
import { Box, Image, Text } from '@kgx/ui';
import type { SearchHit, SearchPreview } from '../../core/search.js';
import { HitIcon } from './list.js';
import { useTranslation } from '../../locale/i18n.js';

const MOST_TEXT = 1200;
const LINE = 17;

/** The part of a long text where the first mark is. */
export function partOf(text: string, marks: readonly string[]): string {
  if (text.length <= MOST_TEXT) return text;
  const plain = plainText(text);
  const at = Math.min(...marks.map((mark) => plain.indexOf(mark)).filter((place) => place >= 0));
  const from = Number.isFinite(at) ? Math.max(0, at - MOST_TEXT / 3) : 0;
  return `${from > 0 ? '…' : ''}${text.slice(from, from + MOST_TEXT)}…`;
}

/** The text cut where the marks begin and end. */
export function marked(
  text: string,
  marks: readonly string[],
): readonly { readonly text: string; readonly mark: boolean }[] {
  const sought = marks.filter((mark) => mark !== '');
  if (sought.length === 0) return [{ text, mark: false }];
  const escaped = sought.map((mark) => mark.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text
    .split(new RegExp(`(${escaped.join('|')})`, 'giu'))
    .map((part, index) => ({ text: part, mark: index % 2 === 1 }))
    .filter((part) => part.text !== '');
}

export function Preview({
  hit,
  preview,
  height,
}: {
  readonly hit: SearchHit;
  readonly preview: SearchPreview | null;
  readonly height: number;
}) {
  const t = useTranslation();
  const {
    title,
    detail,
    large,
    text,
    marks = [],
    rows = [],
    color,
    image,
  } = preview ?? {
    title: hit.title,
  };
  return (
    <Box
      role="group"
      ariaLabel={t('Preview')}
      dataKind="search-preview"
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          alignItems: 'center',
          gap: px(10),
          height: px(height),
          padding: insets(18, 16),
          overflow: 'auto',
        },
      }}
    >
      {color ? (
        <Box
          style={{
            layout: { width: pct(100), height: px(110), flexShrink: 0 },
            corners: corners(18, 'superellipse', 1.4),
            material: new SolidMaterial(parseColorInput(color, rgba(0, 0, 0))),
          }}
        />
      ) : image ? (
        <Image
          src={image}
          alt=""
          style={{ layout: { maxWidth: pct(100), height: px(150), flexShrink: 0 } }}
        />
      ) : (
        large === undefined && <HitIcon icon={hit.icon} size={64} />
      )}
      {large !== undefined && (
        <Text
          tone="primary"
          weight={600}
          size={large.length > 24 ? 20 : large.length > 14 ? 28 : 40}
          style={{ typography: { align: 'center' } }}
        >
          {large}
        </Text>
      )}
      <Text tone="primary" size={15} weight={600} style={{ typography: { align: 'center' } }}>
        {title}
      </Text>
      {detail && (
        <Text tone="secondary" size={12} style={{ typography: { align: 'center' } }}>
          {detail}
        </Text>
      )}
      {text && (
        <Box style={{ layout: { display: 'flex', direction: 'column', width: pct(100) } }}>
          {partOf(text, marks)
            .split('\n')
            .map((line, at) => (
              // A line of a text has no name but its place. An empty one keeps its height.
              <Text key={at} tone="primary" size={12} style={{ layout: { minHeight: px(LINE) } }}>
                {marked(line, marks).map((part, index) =>
                  part.mark ? (
                    <Text
                      key={index}
                      weight={700}
                      size={12}
                      style={{ typography: { color: colorToken('accent') } }}
                    >
                      {part.text}
                    </Text>
                  ) : (
                    part.text
                  ),
                )}
              </Text>
            ))}
        </Box>
      )}
      {rows.length > 0 && (
        <Box
          style={{
            layout: { display: 'flex', direction: 'column', gap: px(6), width: pct(100) },
          }}
        >
          {rows.map(([name, value]) => (
            <Box key={name} style={{ layout: { display: 'flex', direction: 'row', gap: px(10) } }}>
              <Text tone="secondary" size={12} style={{ layout: { width: px(64), flexShrink: 0 } }}>
                {name}
              </Text>
              <Text
                tone="primary"
                size={12}
                style={{ layout: { flexGrow: 1, flexShrink: 1, minWidth: px(0) } }}
              >
                {value}
              </Text>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
