/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, Pressable, Row, Stack, Text } from '../elements.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { KgxScrollArea } from '../overlays.js';
import { useSay } from '../provider/language.js';

interface GlyphBlock {
  readonly id: string;
  readonly label: string;
  readonly chars: readonly string[];
}

function rangeChars(start: number, end: number): readonly string[] {
  const out: string[] = [];
  for (let cp = start; cp <= end; cp++) out.push(String.fromCodePoint(cp));
  return out;
}

const GLYPH_BLOCKS: readonly GlyphBlock[] = [
  { id: 'latin', label: 'Basic Latin', chars: rangeChars(0x21, 0x7e) },
  { id: 'latin-ext', label: 'Latin Extended', chars: rangeChars(0xc0, 0xff) },
  { id: 'cyrillic', label: 'Cyrillic', chars: rangeChars(0x0410, 0x044f) },
  { id: 'greek', label: 'Greek', chars: rangeChars(0x0391, 0x03c9) },
  {
    id: 'arrows',
    label: 'Arrows & Math',
    chars: [
      ...rangeChars(0x2190, 0x21a0),
      ...rangeChars(0x2200, 0x2220),
      '±',
      '×',
      '÷',
      '≠',
      '≈',
      '≤',
      '≥',
      '∞',
      '∑',
      '∏',
      '√',
      '∫',
      'π',
      '∆',
    ],
  },
  {
    id: 'emoji',
    label: 'Emoji',
    chars: [
      '😀',
      '🥳',
      '😎',
      '🤔',
      '❤️',
      '🔥',
      '✨',
      '🚀',
      '🌈',
      '☀️',
      '🌙',
      '⭐',
      '🦊',
      '🐱',
      '🐧',
      '🐳',
      '🌸',
      '🍊',
      '🍣',
      '☕',
      '💻',
      '🎨',
      '🎵',
      '🏆',
      '🇺🇦',
      '🇨🇦',
      '🇺🇸',
      '🇬🇧',
      '🇩🇪',
      '🇫🇷',
      '🇯🇵',
      '🇰🇷',
    ],
  },
];

export interface GlyphRepertoireProps {
  readonly fontFamily: string;
  readonly defaultBlock?: string;
  readonly onCopyGlyph?: (glyph: string) => void;
  readonly height?: number;
  readonly style?: UiStyleSpec;
}

/** Unicode glyph repertoire grid with block selector and scalar codepoint inspector. */
export function GlyphRepertoire({
  fontFamily,
  defaultBlock = 'latin',
  onCopyGlyph,
  height = 300,
  style,
}: GlyphRepertoireProps): React.ReactElement {
  const t = useSay();
  const [blockId, setBlockId] = React.useState(defaultBlock);
  const block = GLYPH_BLOCKS.find((b) => b.id === blockId) ?? GLYPH_BLOCKS[0];
  const [selected, setSelected] = React.useState(block?.chars[0] ?? 'A');

  React.useEffect(() => {
    if (block && !block.chars.includes(selected)) {
      setSelected(block.chars[0] ?? 'A');
    }
  }, [block, selected]);

  const codepoint = [...selected]
    .map((c) => `U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}`)
    .join(' ');

  return (
    <Stack dataKind="glyph-repertoire" gapPx={10} style={style}>
      <Row align="center" justify="between" gapPx={8} wrap>
        <Row align="center" gapPx={4} wrap>
          {GLYPH_BLOCKS.map((item) => {
            const active = item.id === block?.id;
            return (
              <Pressable
                key={item.id}
                ariaPressed={active}
                onActivate={() => setBlockId(item.id)}
                style={{
                  layout: { padding: insets(4, 10) },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : colorToken('controlFill'),
                  ),
                }}
              >
                <Text
                  size={11.5}
                  weight={active ? 600 : 400}
                  tone={active ? 'accent' : 'secondary'}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </Row>

        <Row align="center" gapPx={8}>
          <Text fontFamilyName={fontFamily} size={20} style={{ typography: { lineHeight: 1 } }}>
            {selected}
          </Text>
          <Text size={11.5} tone="muted" mono>
            {codepoint}
          </Text>
          {onCopyGlyph && (
            <Button
              size="sm"
              variant="plain"
              icon={<KgxIcon name="copy" size={12} />}
              onPress={() => onCopyGlyph(selected)}
            >
              {t('Copy')}
            </Button>
          )}
        </Row>
      </Row>

      <KgxScrollArea
        style={{
          layout: { height: px(height), width: pct(100) },
          corners: corners(14, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
        }}
      >
        <Box
          style={{
            layout: {
              display: 'grid',
              gridColumns: 10,
              gap: px(4),
              width: pct(100),
              padding: insets(10),
            },
          }}
        >
          {(block?.chars ?? []).map((ch, idx) => {
            const active = ch === selected;
            return (
              <Pressable
                key={`${block?.id}-${idx}`}
                ariaLabel={t('Glyph {glyph}', { glyph: ch })}
                ariaPressed={active}
                onActivate={() => setSelected(ch)}
                style={{
                  layout: {
                    height: px(40),
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: insets(0),
                  },
                  corners: corners(8, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('selectionHighlight') : transparentColor,
                  ),
                  border: {
                    width: 0.5,
                    style: 'solid',
                    color: active ? colorToken('accent') : colorToken('borderSubtle'),
                  },
                  states: {
                    hover: { material: new SolidMaterial(colorToken('controlFillHover')) },
                  },
                }}
              >
                <Text
                  fontFamilyName={fontFamily}
                  size={18}
                  style={{ typography: { lineHeight: 1 } }}
                >
                  {ch}
                </Text>
              </Pressable>
            );
          })}
        </Box>
      </KgxScrollArea>
    </Stack>
  );
}
