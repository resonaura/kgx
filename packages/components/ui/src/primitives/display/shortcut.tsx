/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px, type ColorValue } from '@kgx/ir';
import { Row, Text } from '../elements.js';
import { useIconOptions, useIconProvider } from '../icons/context.js';
import { KgxIcon } from '../icons/lucide.js';
import { resolveKbdIcon } from '../icons/packs/kbd.js';

/** `command` writes `⇧⌘N`, and `control` writes `Ctrl+Shift+N` for the same keys. */
export type KeyStyle = 'command' | 'control';

const SIGNS: Readonly<Record<string, { readonly icon: string; readonly word: string }>> = {
  '⌃': { icon: 'ctrl', word: 'Control' },
  '⌥': { icon: 'option', word: 'Alt' },
  '⇧': { icon: 'shift', word: 'Shift' },
  '⌘': { icon: 'command', word: 'Command' },
  '⇥': { icon: 'tab', word: 'Tab' },
  '↵': { icon: 'enter', word: 'Enter' },
  '⌫': { icon: 'delete', word: 'Backspace' },
  '⎋': { icon: 'escape', word: 'Escape' },
  '←': { icon: 'left', word: 'Left' },
  '→': { icon: 'right', word: 'Right' },
  '↑': { icon: 'up', word: 'Up' },
  '↓': { icon: 'down', word: 'Down' },
};
const HELD = ['⌃', '⌥', '⇧', '⌘'];

interface Surroundings {
  readonly process?: {
    readonly platform?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
  };
  readonly navigator?: { readonly platform?: string };
}

/**
 * The style of the keyboard of this computer. `KGX_KEY_STYLE` comes first, for a system that knows
 * its keyboard better than its name tells.
 */
export function detectKeyStyle({ process, navigator }: Surroundings = globalThis): KeyStyle {
  const wanted = process?.env?.KGX_KEY_STYLE;
  if (wanted === 'command' || wanted === 'control') return wanted;
  const name = process?.platform ?? navigator?.platform ?? '';
  return /^(darwin|mac|ip(hone|ad|od))/i.test(name) ? 'command' : 'control';
}

const KeyStyleContext = React.createContext<KeyStyle | undefined>(undefined);

/** How the menus inside write their keys. Without it, as this computer does. */
export function KeyStyleScope({
  style,
  children,
}: {
  readonly style: KeyStyle | undefined;
  readonly children?: React.ReactNode;
}): React.ReactElement {
  return <KeyStyleContext.Provider value={style}>{children}</KeyStyleContext.Provider>;
}

export function useKeyStyle(): KeyStyle {
  const style = React.useContext(KeyStyleContext);
  return React.useMemo(() => style ?? detectKeyStyle(), [style]);
}

function partsOf(keys: string): { readonly held: readonly string[]; readonly rest: string } {
  const signs = [...keys];
  let end = 0;
  // The last sign is the key itself, also when it is one of those that are held.
  while (end < signs.length - 1 && HELD.includes(signs[end] ?? '')) end += 1;
  return { held: signs.slice(0, end), rest: signs.slice(end).join('') };
}

/** `⇧⌘N` in words. With `control` the main key is Ctrl, and what was Control becomes Super. */
export function shortcutWords(keys: string, style: KeyStyle): string {
  const { held, rest } = partsOf(keys);
  if (held.length === 0) return SIGNS[rest]?.word ?? rest;
  const has = (sign: string): boolean => held.includes(sign);
  const last = SIGNS[rest]?.word ?? rest;
  const words =
    style === 'command'
      ? held.map((sign) => SIGNS[sign]?.word)
      : [
          has('⌘') && has('⌃') && 'Super',
          (has('⌘') || has('⌃')) && 'Ctrl',
          has('⌥') && 'Alt',
          has('⇧') && 'Shift',
        ].filter(Boolean);
  return [...words, last].join('+');
}

export interface ShortcutProps {
  /** As `⇧⌘N`: the signs of the keys that are held, and the key. Other text is shown as it is. */
  readonly keys: string;
  readonly size?: number;
  readonly color?: ColorValue;
}

/** Keys beside a command. The signs are icons, since few fonts have letters for them. */
export function Shortcut({
  keys,
  size = 13,
  color = colorToken('textSecondary'),
}: ShortcutProps): React.ReactElement {
  const style = useKeyStyle();
  const provider = useIconProvider();
  const options = useIconOptions();
  const words = shortcutWords(keys, style);
  const text = (value: string, key?: number) => (
    <Text key={key} size={size} style={{ typography: { color } }}>
      {value}
    </Text>
  );
  const { held, rest } = partsOf(keys);
  const signs = SIGNS[rest] ? [...held, rest] : held;
  if (style === 'control' || signs.length === 0) return text(words);
  return (
    <Row gapPx={1} align="center" ariaLabel={words} style={{ layout: { flexShrink: 0 } }}>
      {signs.map((sign, at) => {
        const icon = resolveKbdIcon(SIGNS[sign]?.icon ?? '', provider, options);
        return icon ? (
          <KgxIcon
            key={at}
            icon={icon}
            size={sign === '⇧' ? size + 1 : size - 1}
            strokeWidth={2}
            color={color}
          />
        ) : (
          text(sign, at)
        );
      })}
      {signs.length === held.length && (
        <Row justify="center" style={{ layout: { minWidth: px(size * 0.75), flexShrink: 0 } }}>
          {text(rest)}
        </Row>
      )}
    </Row>
  );
}
