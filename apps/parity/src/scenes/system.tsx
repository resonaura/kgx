/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Parts of a whole desktop: its picture, its blur, its dialogs, and blocks of a page in edit. */

import { px, rgba } from '@kgx/ir';
import {
  BlockMicroToolbar,
  Box,
  EditableImageBlock,
  EditableRuleBlock,
  EmojiPickerItem,
  KgxWallpaperProvider,
  PopoverShield,
  SearchField,
  SystemDialogHostProvider,
  Text,
  UiLanguageProvider,
  useResolvedWallpaper,
  VariableBlur,
  VirtualList,
  WallpaperSurface,
} from '@kgx/ui';
import type { Specimen } from '../../../studio/src/gallery/types.js';

const nothing = (): void => undefined;
const SPAN = { startLine: 1, endLine: 1 };
const DIALOGS = { upsert: nothing, remove: nothing };

/** Every built-in text gets quotes here, so the picture shows that it went through the language. */
const QUOTED = { say: (text: string): string => `«${text}»` };
const ROWS = Array.from({ length: 200 }, (_, at) => `Row ${at + 1}`);

/** A picture of colours only, so that no file is loaded. */
function Picture() {
  const wallpaper = useResolvedWallpaper();
  const { primaryImage: _first, secondaryImage: _second, ...colours } = wallpaper;
  return (
    <Box
      style={{
        layout: { position: 'relative', width: px(280), height: px(160), overflow: 'hidden' },
      }}
    >
      <WallpaperSurface wallpaper={colours} transitionMs={0} />
    </Box>
  );
}

export const system: readonly Specimen[] = [
  {
    name: 'Wallpaper',
    render: () => (
      <KgxWallpaperProvider>
        <Picture />
      </KgxWallpaperProvider>
    ),
  },
  {
    name: 'VariableBlur',
    render: () => (
      <Box style={{ layout: { position: 'relative', width: px(300), height: px(200) } }}>
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(0), left: px(0) },
              width: px(150),
              height: px(200),
            },
            material: { kind: 'solid', color: rgba(217, 102, 64) },
          }}
        />
        <VariableBlur
          maxRadius={12}
          spread={30}
          cornerRadius={20}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(20), left: px(40) },
              width: px(220),
              height: px(160),
            },
          }}
        />
      </Box>
    ),
  },
  {
    name: 'Around a tree',
    render: () => (
      <SystemDialogHostProvider host={DIALOGS}>
        <PopoverShield value>
          <Text>Under a lock screen</Text>
        </PopoverShield>
      </SystemDialogHostProvider>
    ),
  },
  {
    name: 'UiLanguageProvider',
    render: () => (
      <UiLanguageProvider value={QUOTED}>
        <SearchField />
      </UiLanguageProvider>
    ),
  },
  {
    name: 'VirtualList',
    render: () => (
      <VirtualList
        items={ROWS}
        getKey={(row) => row}
        rowHeight={28}
        ariaLabel="Rows"
        hideScrollBar
        style={{ layout: { width: px(240), height: px(168) } }}
        renderItem={(row) => <Text>{row}</Text>}
      />
    ),
  },
  { name: 'EmojiPickerItem', render: () => <EmojiPickerItem emoji="🍋" label="Lemon" /> },
  {
    name: 'Blocks of a page',
    wide: true,
    render: () => (
      <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(16) } }}>
        <BlockMicroToolbar
          block={{ ...SPAN, id: 'text', type: 'paragraph', text: 'Text', runs: [] }}
          value="Text"
          listNumber={1}
          onPatch={nothing}
          onInsertAfter={nothing}
          onDelete={nothing}
          onDeactivate={nothing}
        />
        <EditableRuleBlock
          block={{ ...SPAN, id: 'rule', type: 'rule', raw: '---' }}
          editing
          readOnly={false}
          onActivate={nothing}
          onInsertAfter={nothing}
          onDelete={nothing}
        />
        <EditableImageBlock
          block={{ ...SPAN, id: 'image', type: 'image', alt: 'A picture', url: '' }}
          editing
          readOnly={false}
          onActivate={nothing}
          onDeactivate={nothing}
          onPatch={nothing}
          onDelete={nothing}
        />
      </Box>
    ),
  },
];
