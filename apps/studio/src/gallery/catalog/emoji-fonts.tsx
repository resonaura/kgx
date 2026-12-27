/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useState } from 'react';
import {
  EmojiButton,
  EmojiPanel,
  FontSpecimen,
  FontWaterfall,
  GlyphRepertoire,
  Row,
  Stack,
  Text,
} from '@kgx/ui';
import type { Category } from '../types.js';

function EmojiPanelDemo() {
  const [picked, setPicked] = useState('🥳');
  return (
    <Stack gapPx={10}>
      <EmojiPanel onSelect={(emoji) => setPicked(emoji)} />
      <Row gapPx={8} align="center">
        <Text size={12} tone="muted">
          Selected:
        </Text>
        <Text fontFamily="emoji" size={18}>
          {picked}
        </Text>
      </Row>
    </Stack>
  );
}

function EmojiButtonDemo() {
  const [picked, setPicked] = useState('🚀');
  return (
    <Row gapPx={10} align="center">
      <EmojiButton value={picked} onSelect={(emoji) => setPicked(emoji)} />
      <Text size={12.5} tone="secondary">
        Active glyph: {picked}
      </Text>
    </Row>
  );
}

export const emojiFontsCategory: Category = {
  id: 'emoji-fonts',
  title: 'Emoji & Typography Tools',
  specimens: [
    {
      name: 'EmojiPanel',
      description:
        'Categorized system emoji picker with multilingual search, Fitzpatrick skin tones, recents, and Unicode inspector.',
      wide: true,
      render: () => <EmojiPanelDemo />,
    },
    {
      name: 'EmojiButton',
      description: 'Compact toolbar button that opens EmojiPanel in a popover.',
      render: () => <EmojiButtonDemo />,
    },
    {
      name: 'FontSpecimen',
      description:
        'Interactive editable font specimen card with weight, italic, and optical size controls.',
      wide: true,
      render: () => <FontSpecimen fontFamily="Inter" />,
    },
    {
      name: 'FontWaterfall',
      description: 'Multi-size legibility waterfall from caption to display scale.',
      wide: true,
      render: () => <FontWaterfall fontFamily="Inter" />,
    },
    {
      name: 'GlyphRepertoire',
      description: 'Unicode block repertoire grid with codepoint inspector.',
      wide: true,
      render: () => <GlyphRepertoire fontFamily="Inter" height={220} />,
    },
  ],
};
