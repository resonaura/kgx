/* SPDX-License-Identifier: Apache-2.0. */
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
import { composeStyles } from '../../../styles/sheet.js';
import type { ControlSize } from '../../../tokens/controls.js';
import { useKgxUi } from '../../context.js';
import { Box, Grid, Pressable, Row, ScrollView, Stack, Text, TextInput } from '../../elements.js';
import { KgxPopover } from '../../feedback.js';
import { useControllable } from '../../kit/controllable.js';

export interface EmojiEntry {
  readonly emoji: string;
  readonly name: string;
  readonly category: string;
  readonly keywords: readonly string[];
}

export const DEFAULT_EMOJI_CATALOG: readonly EmojiEntry[] = [
  { emoji: '😀', name: 'Grinning', category: 'Smileys', keywords: ['happy', 'smile'] },
  { emoji: '😄', name: 'Smiling', category: 'Smileys', keywords: ['joy', 'laugh'] },
  { emoji: '🥳', name: 'Partying', category: 'Smileys', keywords: ['celebrate', 'party'] },
  { emoji: '🤔', name: 'Thinking', category: 'Smileys', keywords: ['think', 'idea'] },
  { emoji: '👍', name: 'Thumbs Up', category: 'Gestures', keywords: ['approve', 'ok', 'yes'] },
  { emoji: '👏', name: 'Clapping', category: 'Gestures', keywords: ['bravo', 'applause'] },
  { emoji: '🙌', name: 'Raising Hands', category: 'Gestures', keywords: ['celebrate', 'hooray'] },
  { emoji: '🔥', name: 'Fire', category: 'Symbols', keywords: ['hot', 'lit', 'trending'] },
  { emoji: '✨', name: 'Sparkles', category: 'Symbols', keywords: ['magic', 'ai', 'new'] },
  { emoji: '🚀', name: 'Rocket', category: 'Objects', keywords: ['launch', 'ship', 'fast'] },
  { emoji: '🎉', name: 'Confetti', category: 'Objects', keywords: ['party', 'success'] },
  { emoji: '❤️', name: 'Heart', category: 'Symbols', keywords: ['love', 'like'] },
  { emoji: '⚡', name: 'Zap', category: 'Symbols', keywords: ['fast', 'power'] },
  { emoji: '💡', name: 'Light Bulb', category: 'Objects', keywords: ['idea', 'tip'] },
  { emoji: '✅', name: 'Check Mark', category: 'Symbols', keywords: ['done', 'pass'] },
  { emoji: '🎯', name: 'Bullseye', category: 'Objects', keywords: ['target', 'goal'] },
];

export const DEFAULT_SKIN_TONES = ['👋', '👋🏻', '👋🏼', '👋🏽', '👋🏾', '👋🏿'] as const;

interface EmojiPickerCtx {
  readonly value: string;
  readonly selectEmoji: (emoji: string) => void;
  readonly query: string;
  readonly setQuery: (q: string) => void;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly skinToneIndex: number;
  readonly setSkinToneIndex: (idx: number) => void;
  readonly size: ControlSize;
}

const EmojiPickerContext = React.createContext<EmojiPickerCtx | null>(null);

export interface EmojiPickerProps {
  readonly id?: string;
  readonly value?: string;
  readonly defaultValue?: string;
  readonly onChange?: (emoji: string) => void;
  readonly size?: ControlSize;
  readonly placement?: 'top' | 'bottom' | 'left' | 'right';
  readonly inline?: boolean;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}

function EmojiPickerRoot({
  id,
  value: controlledValue,
  defaultValue = '😀',
  onChange,
  size = 'md',
  placement = 'bottom',
  inline = false,
  className,
  style,
  children,
}: EmojiPickerProps): React.ReactElement {
  const [value, setValue] = useControllable(controlledValue, defaultValue, onChange);
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [skinToneIndex, setSkinToneIndex] = React.useState(0);

  const selectEmoji = (emoji: string) => {
    setValue(emoji);
    setOpen(false);
  };

  const ctxVal: EmojiPickerCtx = {
    value,
    selectEmoji,
    query,
    setQuery,
    open,
    setOpen,
    skinToneIndex,
    setSkinToneIndex,
    size,
  };

  if (inline) {
    return (
      <EmojiPickerContext.Provider value={ctxVal}>
        <Box id={id} className={className} dataKind="emoji-picker" style={style}>
          {children ?? <EmojiPickerContent />}
        </Box>
      </EmojiPickerContext.Provider>
    );
  }

  const nodes = React.Children.toArray(children);
  const triggerNode = nodes.find((n) => React.isValidElement(n) && n.type === EmojiPickerTrigger);
  const popoverNode = nodes.find((n) => React.isValidElement(n) && n.type === EmojiPickerPopover);

  return (
    <EmojiPickerContext.Provider value={ctxVal}>
      <Box id={id} className={className} dataKind="emoji-picker" style={style}>
        <KgxPopover
          open={open}
          placement={placement}
          onOpenChange={setOpen}
          trigger={
            triggerNode ?? (
              <EmojiPickerTrigger>
                <EmojiPickerValue />
              </EmojiPickerTrigger>
            )
          }
        >
          {popoverNode ?? (
            <EmojiPickerPopover>
              <EmojiPickerContent />
            </EmojiPickerPopover>
          )}
        </KgxPopover>
      </Box>
    </EmojiPickerContext.Provider>
  );
}

export function EmojiPickerTrigger({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(EmojiPickerContext);
  return (
    <Pressable
      ariaExpanded={ctx?.open}
      ariaHasPopup="dialog"
      className={className}
      onActivate={() => ctx?.setOpen(!ctx.open)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: insets(6, 10),
          },
          material: new SolidMaterial(colorToken('card')),
          corners: corners(8),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          cursor: 'pointer',
        },
        style,
      )}
    >
      {children}
    </Pressable>
  );
}

export function EmojiPickerValue({
  className,
  style,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(EmojiPickerContext);
  return (
    <Text size={18} className={className} style={style}>
      {ctx?.value ?? '😀'}
    </Text>
  );
}

export function EmojiPickerPopover({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const { theme } = useKgxUi();
  return (
    <Box
      className={className}
      dataKind="emoji-picker-popover"
      style={composeStyles(
        {
          layout: { width: px(280), padding: insets(10) },
          material: new SolidMaterial(colorToken('surfaceElevated')),
          corners: corners(theme.palette.radii.panel),
          border: { width: 1, style: 'solid', color: colorToken('border') },
        },
        style,
      )}
    >
      {children}
    </Box>
  );
}

export function EmojiPickerContent({
  filter,
  renderEmptyState,
  className,
  style,
  children,
}: {
  readonly filter?: (entry: EmojiEntry, query: string) => boolean;
  readonly renderEmptyState?: () => React.ReactNode;
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  const ctx = React.useContext(EmojiPickerContext);
  const query = ctx?.query ?? '';
  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return DEFAULT_EMOJI_CATALOG;
    return DEFAULT_EMOJI_CATALOG.filter((e) =>
      filter
        ? filter(e, q)
        : e.name.toLowerCase().includes(q) || e.keywords.some((k) => k.includes(q)),
    );
  }, [filter, query]);

  return (
    <Stack gapPx={8} className={className} dataKind="emoji-picker-content" style={style}>
      <TextInput
        value={query}
        placeholder="Search emoji..."
        onChange={(next) => ctx?.setQuery(next)}
        style={{
          layout: { width: pct(100), padding: insets(6, 10) },
          material: new SolidMaterial(colorToken('surfaceSecondary')),
          corners: corners(8),
          border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
        }}
      />
      {children ??
        (filtered.length === 0 && renderEmptyState ? (
          renderEmptyState()
        ) : (
          <EmojiPickerGrid>
            {filtered.map((entry) => (
              <EmojiPickerItem key={entry.emoji} emoji={entry.emoji} label={entry.name} />
            ))}
          </EmojiPickerGrid>
        ))}
    </Stack>
  );
}

export function EmojiPickerGrid({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <ScrollView style={{ layout: { maxHeight: px(200) } }}>
      <Grid columns={6} gapPx={4} className={className} dataKind="emoji-picker-grid" style={style}>
        {children}
      </Grid>
    </ScrollView>
  );
}

export function EmojiPickerItem({
  emoji,
  label,
  className,
  style,
}: {
  readonly emoji: string;
  readonly label?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(EmojiPickerContext);
  const selected = ctx?.value === emoji;
  return (
    <Pressable
      ariaLabel={label ?? emoji}
      className={className}
      onActivate={() => ctx?.selectEmoji(emoji)}
      style={composeStyles(
        {
          layout: {
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(36),
            height: px(36),
          },
          material: new SolidMaterial(
            selected ? colorToken('selectionHighlight') : transparentColor,
          ),
          corners: corners(8),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
          states: { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        },
        style,
      )}
    >
      <Text size={18}>{emoji}</Text>
    </Pressable>
  );
}

export function EmojiPickerFooter({
  className,
  style,
  children,
}: {
  readonly className?: string;
  readonly style?: UiStyleSpec;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row
      justify="between"
      align="center"
      className={className}
      style={composeStyles(
        {
          layout: { padding: insets(6, 0, 0, 0) },
          border: {
            width: 0,
            style: 'solid',
            color: transparentColor,
            sides: { top: { width: 1, color: colorToken('borderSubtle') } },
          },
        },
        style,
      )}
    >
      {children}
    </Row>
  );
}

export function EmojiPickerSkinTonePicker({
  children,
}: {
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return (
    <Row gapPx={4} align="center">
      {children}
    </Row>
  );
}

export function EmojiPickerSkinToneOption({
  index,
  emoji,
  className,
  style,
}: {
  readonly index: number;
  readonly emoji?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}): React.ReactElement {
  const ctx = React.useContext(EmojiPickerContext);
  const active = ctx?.skinToneIndex === index;
  return (
    <Pressable
      onActivate={() => ctx?.setSkinToneIndex(index)}
      className={className}
      style={composeStyles(
        {
          layout: {
            width: px(24),
            height: px(24),
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          material: new SolidMaterial(active ? colorToken('selectionHighlight') : transparentColor),
          corners: corners(6),
          border: { width: 0, style: 'none', color: transparentColor },
          cursor: 'pointer',
        },
        style,
      )}
    >
      <Text size={14}>{emoji ?? DEFAULT_SKIN_TONES[index] ?? '👋'}</Text>
    </Pressable>
  );
}

export const EmojiPicker = Object.assign(EmojiPickerRoot, {
  Trigger: EmojiPickerTrigger,
  Value: EmojiPickerValue,
  Popover: EmojiPickerPopover,
  Content: EmojiPickerContent,
  Grid: EmojiPickerGrid,
  Item: EmojiPickerItem,
  Footer: EmojiPickerFooter,
  SkinTonePicker: EmojiPickerSkinTonePicker,
  SkinToneTrigger: EmojiPickerTrigger,
  SkinToneContent: Row,
  SkinToneOption: EmojiPickerSkinToneOption,
});
