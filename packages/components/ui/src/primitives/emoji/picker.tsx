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
import { composeStyles } from '../../styles/sheet.js';
import { Box, Pressable, Row, Stack, Text, TextInput } from '../elements.js';
import { KgxPopover } from '../feedback.js';
import { KgxIcon } from '../icons/lucide.js';
import { Button } from '../kit/button.js';
import { KgxScrollArea } from '../overlays.js';
import {
  applySkinTone,
  codepointsOf,
  EMOJI_CATEGORIES,
  EMOJI_ITEMS,
  searchEmoji,
  SKIN_TONES,
  type EmojiCategoryId,
  type EmojiItem,
  type SkinToneId,
} from './data.js';

export interface EmojiPanelProps {
  readonly onSelect?: (emoji: string, item: EmojiItem) => void;
  /** Recently used emoji characters; uncontrolled internal recents are tracked when omitted. */
  readonly recents?: readonly string[];
  readonly defaultCategory?: EmojiCategoryId;
  readonly defaultSkinTone?: SkinToneId;
  /** Optional explicit emoji font family override (defaults to active theme `emoji` font). */
  readonly emojiFontFamily?: string;
  readonly columns?: number;
  readonly width?: number;
  readonly height?: number;
  readonly showPreview?: boolean;
  readonly showSkinTones?: boolean;
  readonly searchPlaceholder?: string;
  readonly localize?: (label: string) => string;
  readonly style?: UiStyleSpec;
}

const DEFAULT_RECENTS = ['😀', '❤️', '🔥', '✨', '👍', '🥳', '🚀', '🇺🇦'] as const;
const ITEM_BY_CHAR = new Map(EMOJI_ITEMS.map((item) => [item.emoji, item]));

export function EmojiPanel({
  onSelect,
  recents: controlledRecents,
  defaultCategory = 'smileys',
  defaultSkinTone = 'none',
  emojiFontFamily,
  columns = 8,
  width = 344,
  height = 396,
  showPreview = true,
  showSkinTones = true,
  searchPlaceholder = 'Search emoji…',
  localize = (t) => t,
  style,
}: EmojiPanelProps): React.ReactElement {
  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState<EmojiCategoryId>(defaultCategory);
  const [tone, setTone] = React.useState<SkinToneId>(defaultSkinTone);
  const [localRecents, setLocalRecents] = React.useState<readonly string[]>(DEFAULT_RECENTS);
  const recents = controlledRecents ?? localRecents;

  const trimmed = query.trim();
  const visibleItems = React.useMemo<readonly EmojiItem[]>(() => {
    if (trimmed.length > 0) return searchEmoji(trimmed);
    if (category === 'recent') {
      const resolved = recents
        .map((ch) => ITEM_BY_CHAR.get(ch))
        .filter((item): item is EmojiItem => item !== undefined);
      return resolved.length > 0 ? resolved : EMOJI_ITEMS.slice(0, 24);
    }
    return EMOJI_ITEMS.filter((item) => item.category === category);
  }, [trimmed, category, recents]);

  const [hovered, setHovered] = React.useState<EmojiItem | null>(null);
  const previewItem = hovered ?? visibleItems[0] ?? EMOJI_ITEMS[0];
  const previewGlyph = previewItem ? applySkinTone(previewItem, tone) : '';

  const pick = React.useCallback(
    (item: EmojiItem) => {
      const rendered = applySkinTone(item, tone);
      if (controlledRecents === undefined) {
        setLocalRecents((prev) =>
          [item.emoji, ...prev.filter((c) => c !== item.emoji)].slice(0, 24),
        );
      }
      onSelect?.(rendered, item);
    },
    [controlledRecents, onSelect, tone],
  );

  const activeCategoryLabel =
    trimmed.length > 0
      ? localize('Results') + ` (${visibleItems.length})`
      : localize(EMOJI_CATEGORIES.find((c) => c.id === category)?.label ?? 'Emoji');

  const cellSize = Math.max(30, Math.floor((width - 28 - (columns - 1) * 4) / columns));

  return (
    <Stack
      dataKind="emoji-picker"
      role="region"
      ariaLabel={localize('Emoji Picker')}
      gapPx={0}
      style={composeStyles(
        {
          layout: {
            width: px(width),
            height: px(height),
            overflow: 'hidden',
          },
          corners: corners(16, 'superellipse', 1.4),
          material: new SolidMaterial(colorToken('surface')),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        },
        style,
      )}
    >
      {/* Search bar */}
      <Row
        align="center"
        gapPx={8}
        style={{
          layout: { width: pct(100), padding: insets(10, 12, 8, 12), flexShrink: 0 },
        }}
      >
        <Box
          style={{
            layout: {
              flexGrow: 1,
              minWidth: px(0),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              gap: px(6),
              height: px(32),
              padding: insets(0, 10),
            },
            corners: corners(10, 'round'),
            material: new SolidMaterial(colorToken('controlFill')),
            border: { width: 0.5, style: 'solid', color: colorToken('borderSubtle') },
          }}
        >
          <KgxIcon name="search" size={14} color={colorToken('textMuted')} />
          <TextInput
            ariaLabel={localize('Search emoji')}
            placeholder={searchPlaceholder}
            value={query}
            onChange={setQuery}
            style={{
              layout: { flexGrow: 1, minWidth: px(0), height: px(28), padding: insets(0) },
              material: new SolidMaterial(transparentColor),
              border: { width: 0, style: 'none', color: transparentColor },
              typography: { size: 13 },
            }}
          />
          {query.length > 0 && (
            <Pressable
              ariaLabel={localize('Clear search')}
              onActivate={() => setQuery('')}
              style={{
                layout: {
                  width: px(18),
                  height: px(18),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: insets(0),
                },
                corners: corners(999, 'round'),
                material: new SolidMaterial(colorToken('controlFillHover')),
              }}
            >
              <KgxIcon name="close" size={11} color={colorToken('textSecondary')} />
            </Pressable>
          )}
        </Box>
      </Row>

      {/* Category tabs */}
      <Row
        role="tablist"
        ariaLabel={localize('Emoji categories')}
        align="center"
        justify="between"
        gapPx={2}
        style={{
          layout: { padding: insets(0, 10, 8, 10), flexShrink: 0 },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { bottom: { width: 0.5, color: colorToken('borderSubtle') } },
          },
        }}
      >
        {EMOJI_CATEGORIES.map((cat) => {
          const active = trimmed.length === 0 && category === cat.id;
          return (
            <Pressable
              key={cat.id}
              role="tab"
              ariaSelected={active}
              ariaLabel={localize(cat.label)}
              title={localize(cat.label)}
              onActivate={() => {
                setQuery('');
                setCategory(cat.id);
              }}
              style={{
                layout: {
                  width: px(28),
                  height: px(28),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: insets(0),
                },
                corners: corners(8, 'round'),
                material: new SolidMaterial(
                  active ? colorToken('selectionHighlight') : transparentColor,
                ),
                states: {
                  hover: { material: new SolidMaterial(colorToken('controlFillHover')) },
                },
              }}
            >
              <KgxIcon
                name={cat.icon}
                size={14}
                color={active ? colorToken('accent') : colorToken('textSecondary')}
              />
            </Pressable>
          );
        })}
      </Row>

      {/* Category title */}
      <Row
        align="center"
        justify="between"
        style={{ layout: { padding: insets(8, 12, 4, 12), flexShrink: 0 } }}
      >
        <Text size={11} weight={600} tone="muted" style={{ typography: { uppercase: true } }}>
          {activeCategoryLabel}
        </Text>
        <Text size={11} tone="muted" mono>
          {visibleItems.length}
        </Text>
      </Row>

      {/* Emoji grid */}
      <KgxScrollArea style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
        <Box style={{ layout: { padding: insets(4, 10, 10, 10), width: pct(100) } }}>
          {visibleItems.length === 0 ? (
            <Stack
              align="center"
              justify="center"
              gapPx={6}
              style={{ layout: { padding: insets(40, 12), width: pct(100) } }}
            >
              <KgxIcon name="search" size={22} color={colorToken('textMuted')} />
              <Text size={13} tone="muted">
                {localize('No matching emoji')}
              </Text>
            </Stack>
          ) : (
            <Box
              role="grid"
              ariaLabel={activeCategoryLabel}
              style={{
                layout: {
                  display: 'grid',
                  gridColumns: columns,
                  gap: px(4),
                  width: pct(100),
                },
              }}
            >
              {visibleItems.map((item) => {
                const glyph = applySkinTone(item, tone);
                return (
                  <Pressable
                    key={`${item.category}:${item.emoji}`}
                    ariaLabel={item.name}
                    title={item.name}
                    onActivate={() => pick(item)}
                    onPointerEnter={() => setHovered(item)}
                    onFocus={() => setHovered(item)}
                    style={{
                      layout: {
                        width: px(cellSize),
                        height: px(cellSize),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: insets(0),
                      },
                      corners: corners(8, 'round'),
                      material: new SolidMaterial(transparentColor),
                      states: {
                        hover: { material: new SolidMaterial(colorToken('controlFillHover')) },
                        pressed: { material: new SolidMaterial(colorToken('controlFillActive')) },
                        focus: {
                          border: { width: 1.5, style: 'solid', color: colorToken('focusRing') },
                        },
                      },
                    }}
                  >
                    <Text
                      fontFamily="emoji"
                      fontFamilyName={emojiFontFamily}
                      size={21}
                      style={{ typography: { lineHeight: 1 } }}
                    >
                      {glyph}
                    </Text>
                  </Pressable>
                );
              })}
            </Box>
          )}
        </Box>
      </KgxScrollArea>

      {/* Bottom preview & skin tone strip */}
      {(showPreview || showSkinTones) && (
        <Row
          align="center"
          justify="between"
          gapPx={8}
          style={{
            layout: {
              height: px(46),
              padding: insets(0, 12),
              flexShrink: 0,
            },
            material: new SolidMaterial(colorToken('surfaceSecondary')),
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { top: { width: 0.5, color: colorToken('borderSubtle') } },
            },
          }}
        >
          {showPreview && previewItem ? (
            <Row align="center" gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Text
                fontFamily="emoji"
                fontFamilyName={emojiFontFamily}
                size={24}
                style={{ typography: { lineHeight: 1 } }}
              >
                {previewGlyph}
              </Text>
              <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                <Text size={12} weight={600} style={{ typography: { truncate: true } }}>
                  {previewItem.name}
                </Text>
                <Text size={10} tone="muted" mono style={{ typography: { truncate: true } }}>
                  {codepointsOf(previewGlyph)}
                </Text>
              </Stack>
            </Row>
          ) : (
            <Box />
          )}

          {showSkinTones && (
            <Row role="radiogroup" ariaLabel={localize('Skin tone')} align="center" gapPx={3}>
              {SKIN_TONES.map((entry) => {
                const selected = entry.id === tone;
                const hex = entry.swatch;
                const r = parseInt(hex.slice(1, 3), 16);
                const g = parseInt(hex.slice(3, 5), 16);
                const b = parseInt(hex.slice(5, 7), 16);
                return (
                  <Pressable
                    key={entry.id}
                    role="radio"
                    ariaChecked={selected}
                    ariaLabel={localize('Skin tone') + ' · ' + `${localize(entry.label)}`}
                    title={localize(entry.label)}
                    onActivate={() => setTone(entry.id)}
                    style={{
                      layout: {
                        width: px(16),
                        height: px(16),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        padding: insets(0),
                      },
                      corners: corners(999, 'round'),
                      material: new SolidMaterial(transparentColor),
                      border: {
                        width: 1.5,
                        style: 'solid',
                        color: selected ? colorToken('accent') : transparentColor,
                      },
                    }}
                  >
                    <Box
                      ariaHidden
                      style={{
                        layout: { width: px(10), height: px(10) },
                        corners: corners(999, 'round'),
                        material: new SolidMaterial({ kind: 'rgba', r, g, b, a: 1 }),
                      }}
                    />
                  </Pressable>
                );
              })}
            </Row>
          )}
        </Row>
      )}
    </Stack>
  );
}

export interface EmojiButtonProps extends EmojiPanelProps {
  readonly value?: string;
  readonly label?: string;
  readonly open?: boolean;
  readonly onOpenChange?: (open: boolean) => void;
}

/** Button trigger opening `EmojiPanel` in a popover, matching `ColorPicker` & `DatePicker`. */
export function EmojiButton({
  value = '😀',
  label = 'Pick emoji',
  open: controlledOpen,
  onOpenChange,
  onSelect,
  emojiFontFamily,
  ...pickerProps
}: EmojiButtonProps): React.ReactElement {
  const [innerOpen, setInnerOpen] = React.useState(false);
  const open = controlledOpen ?? innerOpen;
  const setOpen = (next: boolean): void => {
    if (controlledOpen === undefined) setInnerOpen(next);
    onOpenChange?.(next);
  };
  return (
    <KgxPopover
      bare
      open={open}
      onOpenChange={setOpen}
      placement="bottom"
      align="start"
      trigger={
        <Button variant="glass" size="sm" aria-label={label} onPress={() => setOpen(!open)}>
          <Row align="center" gapPx={6}>
            <Text
              fontFamily="emoji"
              fontFamilyName={emojiFontFamily}
              size={16}
              style={{ typography: { lineHeight: 1 } }}
            >
              {value}
            </Text>
            <KgxIcon name="chevron-down" size={12} color={colorToken('textSecondary')} />
          </Row>
        </Button>
      }
    >
      <EmojiPanel
        {...pickerProps}
        emojiFontFamily={emojiFontFamily}
        onSelect={(emoji, item) => {
          onSelect?.(emoji, item);
          setOpen(false);
        }}
      />
    </KgxPopover>
  );
}
