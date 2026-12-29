/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { autoLength, colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Image, KgxIcon, Pressable, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { SIGNS } from '../icons.js';
import { isGap } from '../html/look.js';
import type { Align, Inline, Look } from '../html/paper.js';
import { frameStyle, lettersOf, value, type Inside } from './paper.js';

function Picture({
  inline,
  page,
}: {
  readonly inline: Inline & { kind: 'picture' };
  readonly page: Inside;
}) {
  const t = useTranslation();
  const [shape, setShape] = React.useState<readonly [number, number]>([0, 0]);
  const { src, alt, width, height, link } = inline;
  const data = src.startsWith('data:') ? src : page.pictures[src];
  const [wide, high] = shape;
  if (data === undefined) {
    // Something small and without a name is an ornament that nobody misses.
    if (alt === '' && (width ?? 100) < 60) return null;
    return (
      <Box
        role="img"
        ariaLabel={alt || t('Picture')}
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            gap: px(6),
            padding: insets(6, 10),
            maxWidth: pct(100),
          },
          corners: corners(8, 'round'),
          material: new SolidMaterial(
            page.own ? rgba(0, 0, 0, 0.05) : colorToken('textPrimary', 0.06),
          ),
        }}
      >
        <KgxIcon
          icon={SIGNS.picture}
          size={16}
          color={page.own ? rgba(110, 110, 115) : colorToken('textMuted')}
        />
        <Text
          size={12}
          style={{
            typography: { color: page.own ? rgba(110, 110, 115) : colorToken('textMuted') },
          }}
        >
          {alt || t('Picture')}
        </Text>
      </Box>
    );
  }
  const natural = width ?? (wide || 320);
  const shown = Math.min(natural * page.zoom, page.width);
  const ratio = wide > 0 && high > 0 ? high / wide : width && height ? height / width : 0.66;
  const image = (
    <Image
      src={data}
      alt={alt}
      objectFit="contain"
      onLoad={(size) => {
        if (size.width > 0 && size.height > 0) setShape([size.width, size.height]);
      }}
      style={{
        layout: { width: px(shown), height: px(shown * ratio), maxWidth: pct(100) },
        corners: corners(6, 'round'),
      }}
    />
  );
  if (link === null) return image;
  return (
    <Pressable
      role="link"
      ariaLabel={alt || link}
      title={link}
      onActivate={() => page.onLink(link)}
    >
      {image}
    </Pressable>
  );
}

/** Words with the spaces after them, so that a line breaks between them. */
const WORDS =
  /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]\s*|[^\s\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]{1,28}\s*|\s+/gu;

const sameLook = (one: Look, other: Look): boolean =>
  Object.entries(one).every(([key, was]) => Reflect.get(other, key) === was);

export function Lines({
  inlines,
  align,
  line,
  page,
}: {
  readonly inlines: readonly Inline[];
  readonly align: Align;
  readonly line: number;
  readonly page: Inside;
}): React.ReactElement {
  const rows: Inline[][] = [[]];
  for (const one of isGap(inlines) ? [] : inlines)
    if (one.kind === 'break') rows.push([]);
    else rows.at(-1)?.push(one);
  const justify = align === 'left' ? 'start' : align === 'right' ? 'end' : 'center';
  return (
    <>
      {rows.map((row, at) => {
        const [first] = row;
        const runs = row.flatMap((one) => (one.kind === 'run' ? [one] : []));
        const plain = first?.kind === 'run' && first.look.link === null && !first.look.behind;
        if (row.length === 0)
          return (
            <Box
              key={at}
              style={{ layout: { height: px(page.size * page.zoom * line), flexShrink: 0 } }}
            />
          );
        // One look is one text, which breaks and is chosen as a whole.
        if (
          plain &&
          runs.length === row.length &&
          runs.every(({ look }) => sameLook(look, first.look))
        )
          return (
            <Text
              key={at}
              style={{
                layout: { width: pct(100) },
                typography: { ...lettersOf(first.look, line, page), align, whiteSpace: 'pre-wrap' },
              }}
            >
              {runs.map(({ text }) => text).join('')}
            </Text>
          );
        return (
          <Box
            key={at}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                wrap: 'wrap',
                alignItems: 'baseline',
                justifyContent: justify,
                width: pct(100),
              },
            }}
          >
            {row.map((one, index) => (
              <Piece key={index} one={one} line={line} page={page} />
            ))}
          </Box>
        );
      })}
    </>
  );
}

function Piece({
  one,
  line,
  page,
}: {
  readonly one: Inline;
  readonly line: number;
  readonly page: Inside;
}): React.ReactNode {
  if (one.kind === 'picture') return <Picture inline={one} page={page} />;
  if (one.kind === 'break') return null;
  if (one.kind === 'button') {
    const { link, runs, frame } = one;
    const words = runs.map(({ text }) => text).join('');
    const look = runs[0]?.look;
    return (
      <Pressable
        role="link"
        ariaLabel={words}
        title={link ?? undefined}
        disabled={link === null}
        onActivate={() => link !== null && page.onLink(link)}
        style={{
          ...frameStyle(frame, page),
          layout: { ...frameStyle(frame, page).layout, width: autoLength },
        }}
      >
        {look && <Text style={{ typography: lettersOf(look, 1.3, page) }}>{words}</Text>}
      </Pressable>
    );
  }
  const { text, look } = one;
  const typography = { ...lettersOf(look, line, page), whiteSpace: 'pre' } as const;
  const behind = look.behind ? { material: new SolidMaterial(value(look.behind)) } : {};
  const words = text.match(WORDS) ?? [];
  const { link } = look;
  return words.map((word, at) =>
    link === null ? (
      <Text key={at} style={{ typography, ...behind }}>
        {word}
      </Text>
    ) : (
      <Pressable
        key={at}
        role="link"
        // Read once, not word by word.
        ariaLabel={at === 0 ? text : undefined}
        tabIndex={at > 0 ? -1 : 0}
        title={link}
        onActivate={() => page.onLink(link)}
        style={{ cursor: 'pointer', layout: { padding: insets(0) }, ...behind }}
      >
        <Text style={{ typography }}>{word}</Text>
      </Pressable>
    ),
  );
}
