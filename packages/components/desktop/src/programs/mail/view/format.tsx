/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import {
  ActionMenu,
  Box,
  EmojiPanel,
  Input,
  KgxIcon,
  KgxPopover,
  Pressable,
  Row,
  Text,
  type MenuEntry,
} from '@kgx/ui';
import { localizeMenu, useLocalize, useTranslation, type Message } from '../../../locale/i18n.js';
import { inkColor } from '../../notes/editor/look.js';
import { isLink } from '../../notes/library/read.js';
import { isCaret } from '../../notes/text/choice.js';
import { insertText } from '../../notes/text/edit.js';
import { withMark } from '../../notes/text/runs.js';
import {
  align,
  chosenKind,
  chosenMarks,
  indent,
  restyle,
  setKind,
  toggle,
  toggleQuote,
} from '../../notes/text/style.js';
import { INKS, TOGGLES, type Draft, type Face, type Ink } from '../../notes/text/types.js';
import type { Writer } from '../../notes/text/writer.js';
import type { Source } from '../icons.js';
import { Hair } from './parts.js';

const FONTS: readonly (readonly [face: Face | undefined, name: Message])[] = [
  [undefined, 'Sans Serif'],
  ['serif', 'Serif'],
  ['mono', 'Monospaced'],
  ['rounded', 'Rounded'],
];
const SIZES = [11, 12, 13, 14, 16, 18, 24, 32, 48] as const;
const INK_NAMES: Readonly<Record<Ink, Message>> = {
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  teal: 'Teal',
  blue: 'Blue',
  violet: 'Purple',
  rose: 'Pink',
  gray: 'Gray',
};
const LETTERS = {
  bold: ['B', 'Bold', 'Meta+B'],
  italic: ['I', 'Italic', 'Meta+I'],
  underline: ['U', 'Underline', 'Meta+U'],
  strike: ['S', 'Strikethrough', 'Meta+Shift+X'],
} as const;
const line = (path: string): Source => ({
  body: `<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`,
  width: 24,
  height: 24,
});
const ICONS = {
  bullet: line('M9 6.5H19M9 12H19M9 17.5H19M5 6.5H5.1M5 12H5.1M5 17.5H5.1'),
  number: line(
    'M10 6.5H19M10 12H19M10 17.5H19M4.4 5.4L5.6 4.8V8.4M4.4 11.2C5.6 10.2 6.8 11.2 5.8 12.4L4.4 13.8H6.6M4.4 16.4H6.4L5.4 17.6C6.8 17.6 6.8 19.4 5.4 19.4H4.4',
  ),
  quote: line('M5 5V19M9.5 7.5H19M9.5 12H19M9.5 16.5H15'),
  left: line('M5 6.5H19M5 12H14M5 17.5H17'),
  center: line('M5 6.5H19M7.5 12H16.5M6 17.5H18'),
  right: line('M5 6.5H19M10 12H19M7 17.5H19'),
  link: line(
    'M10.4 13.6A3.4 3.4 0 0 0 15.2 13.6L18.4 10.4A3.4 3.4 0 0 0 13.6 5.6L12.4 6.8M13.6 10.4A3.4 3.4 0 0 0 8.8 10.4L5.6 13.6A3.4 3.4 0 0 0 10.4 18.4L11.6 17.2',
  ),
  smile: line(
    'M12 4A8 8 0 1 0 12 20A8 8 0 1 0 12 4M8.6 14C10 16.6 14 16.6 15.4 14M9.2 9.6V10M14.8 9.6V10',
  ),
} as const;

function Key({
  label,
  on = false,
  keys,
  onPress,
  children,
  wide,
}: {
  readonly label: string;
  readonly on?: boolean;
  readonly keys?: string;
  readonly onPress: () => void;
  readonly children: React.ReactNode;
  readonly wide?: boolean;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      ariaPressed={on}
      ariaKeyShortcuts={keys}
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(5),
          height: px(26),
          ...(wide ? {} : { width: px(27) }),
          padding: insets(0, wide ? 8 : 0),
          flexShrink: 0,
        },
        corners: corners(7, 'superellipse', 1.4),
        material: new SolidMaterial(on ? colorToken('accent', 0.18) : transparentColor),
        states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.09)) } },
      }}
    >
      {children}
    </Pressable>
  );
}

function Choose({
  label,
  words,
  items,
}: {
  readonly label: string;
  readonly words: string;
  readonly items: readonly MenuEntry[];
}) {
  const localize = useLocalize();
  const [open, setOpen] = React.useState(false);
  return (
    <ActionMenu
      open={open}
      onOpenChange={setOpen}
      aria-label={label}
      items={localizeMenu(items, localize)}
      trigger={
        <Key wide label={label} on={open} onPress={() => setOpen(!open)}>
          <Text size={12.5}>{words}</Text>
          <KgxIcon name="chevron-down" size={11} color={colorToken('textMuted')} />
        </Key>
      }
    />
  );
}

/** How the letters look: the bar over the text. */
export function FormatBar({
  writer,
  size,
  onBack,
}: {
  readonly writer: Writer;
  readonly size: number;
  /** Gives the keyboard back to the text. */
  readonly onBack: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { draft } = React.useSyncExternalStore(writer.subscribe, writer.state, writer.state);
  const marks = chosenMarks(draft);
  const kind = chosenKind(draft);
  const [inks, setInks] = React.useState(false);
  const [smiles, setSmiles] = React.useState(false);
  const [linking, setLinking] = React.useState(false);
  const [url, setUrl] = React.useState('');
  const act = (change: (now: Draft) => Draft): void => {
    writer.act(change);
    onBack();
  };
  const shown = Math.round(size * (marks.scale ?? 1));
  const head = draft.blocks.find(({ id }) => id === draft.choice.head.block);
  const aligned = head?.type === 'text' ? head.align : 'left';
  const setLink = (): void => {
    const text = url.trim();
    const full = isLink(text) ? text : text.includes('@') ? `mailto:${text}` : `https://${text}`;
    setLinking(false);
    if (text === '') act((now) => restyle(now, (one) => withMark(one, 'link', undefined)));
    else
      act((now) => {
        if (!isCaret(now.choice)) return restyle(now, (one) => withMark(one, 'link', full));
        const begun = restyle(now, (one) => withMark(one, 'link', full));
        return insertText(begun, text);
      });
  };
  const gap = (key: string) => (
    <Box
      key={key}
      ariaHidden
      style={{
        layout: { width: px(1), height: px(16), margin: insets(0, 4), flexShrink: 0 },
        material: new SolidMaterial(colorToken('borderSubtle')),
      }}
    />
  );
  return (
    <Row
      wrap
      align="center"
      gapPx={1}
      role="toolbar"
      ariaLabel={t('Format')}
      style={{
        layout: { position: 'relative', padding: insets(4, 14), width: pct(100), flexShrink: 0 },
      }}
    >
      <Hair side="bottom" />
      <Choose
        label={t('Font')}
        words={t(FONTS.find(([face]) => face === marks.face)?.[1] ?? 'Sans Serif')}
        items={FONTS.map(([face, name]) => ({
          label: name,
          checked: marks.face === face,
          onSelect: () => act((now) => restyle(now, (one) => withMark(one, 'face', face))),
        }))}
      />
      <Choose
        label={t('Size')}
        words={String(shown)}
        items={SIZES.map((one) => ({
          label: String(one),
          checked: one === shown,
          onSelect: () =>
            act((now) =>
              restyle(now, (all) => withMark(all, 'scale', one === size ? undefined : one / size)),
            ),
        }))}
      />
      {gap('letters')}
      {TOGGLES.map((key) => {
        const [sign, label, keys] = LETTERS[key];
        return (
          <Key
            key={key}
            label={localize(label)}
            keys={keys}
            on={marks[key] === true}
            onPress={() => act((now) => toggle(now, key))}
          >
            <Text
              size={13.5}
              weight={key === 'bold' ? 700 : 500}
              style={{
                typography: {
                  ...(key === 'italic' ? { italic: true } : {}),
                  ...(key === 'underline' ? { decoration: 'underline' } : {}),
                  ...(key === 'strike' ? { decoration: 'line-through' } : {}),
                },
              }}
            >
              {sign}
            </Text>
          </Key>
        );
      })}
      <KgxPopover
        open={inks}
        onOpenChange={setInks}
        placement="bottom"
        trigger={
          <Key label={t('Text Color')} on={inks} onPress={() => setInks(!inks)}>
            <Box
              style={{
                layout: { width: px(15), height: px(15) },
                corners: corners(8, 'round'),
                material: new SolidMaterial(
                  marks.ink ? inkColor(marks.ink) : colorToken('textPrimary'),
                ),
              }}
            />
          </Key>
        }
      >
        <Row
          wrap
          gapPx={8}
          role="radiogroup"
          ariaLabel={t('Text Color')}
          style={{ layout: { width: px(160), padding: insets(10) } }}
        >
          {[undefined, ...INKS].map((ink) => (
            <Pressable
              key={ink ?? 'none'}
              role="radio"
              ariaChecked={marks.ink === ink}
              ariaLabel={t(ink ? INK_NAMES[ink] : 'Automatic')}
              title={t(ink ? INK_NAMES[ink] : 'Automatic')}
              onActivate={() => {
                setInks(false);
                act((now) => restyle(now, (one) => withMark(one, 'ink', ink)));
              }}
              style={{
                layout: { width: px(21), height: px(21) },
                corners: corners(11, 'round'),
                material: new SolidMaterial(ink ? inkColor(ink) : colorToken('textPrimary')),
                border: {
                  width: 2.5,
                  style: 'solid',
                  color: marks.ink === ink ? colorToken('accent') : transparentColor,
                },
              }}
            />
          ))}
        </Row>
      </KgxPopover>
      {gap('lists')}
      {(['bullet', 'number'] as const).map((list) => (
        <Key
          key={list}
          label={t(list === 'bullet' ? 'Bulleted List' : 'Numbered List')}
          on={kind === list}
          onPress={() => act((now) => setKind(now, kind === list ? 'body' : list))}
        >
          <KgxIcon icon={ICONS[list]} size={16} />
        </Key>
      ))}
      <Key
        label={t('Quote')}
        on={head?.type === 'text' && head.quote}
        onPress={() => act(toggleQuote)}
      >
        <KgxIcon icon={ICONS.quote} size={16} />
      </Key>
      <Choose
        label={t('Alignment')}
        words={t(aligned === 'left' ? 'Left' : aligned === 'center' ? 'Center' : 'Right')}
        items={[
          {
            label: 'Align Left',
            checked: aligned === 'left',
            onSelect: () => act((now) => align(now, 'left')),
          },
          {
            label: 'Center',
            checked: aligned === 'center',
            onSelect: () => act((now) => align(now, 'center')),
          },
          {
            label: 'Align Right',
            checked: aligned === 'right',
            onSelect: () => act((now) => align(now, 'right')),
          },
          'separator',
          { label: 'Increase Indentation', onSelect: () => act((now) => indent(now, 1)) },
          { label: 'Decrease Indentation', onSelect: () => act((now) => indent(now, -1)) },
        ]}
      />
      {gap('more')}
      <KgxPopover
        open={linking}
        onOpenChange={setLinking}
        placement="bottom"
        trigger={
          <Key
            label={t('Add Link')}
            keys="Meta+K"
            on={linking || marks.link !== undefined}
            onPress={() => {
              setUrl(marks.link ?? '');
              setLinking(!linking);
            }}
          >
            <KgxIcon icon={ICONS.link} size={16} />
          </Key>
        }
      >
        <Box style={{ layout: { width: px(260), padding: insets(10) } }}>
          <Input
            autoFocus
            fullWidth
            aria-label={t('Link')}
            placeholder="https://"
            value={url}
            onChange={setUrl}
            onSubmit={setLink}
          />
        </Box>
      </KgxPopover>
      <KgxPopover
        bare
        open={smiles}
        onOpenChange={setSmiles}
        placement="bottom"
        trigger={
          <Key label={t('Emoji')} on={smiles} onPress={() => setSmiles(!smiles)}>
            <KgxIcon icon={ICONS.smile} size={17} />
          </Key>
        }
      >
        <EmojiPanel
          onSelect={(emoji) => {
            setSmiles(false);
            act((now) => insertText(now, emoji));
          }}
        />
      </KgxPopover>
    </Row>
  );
}
