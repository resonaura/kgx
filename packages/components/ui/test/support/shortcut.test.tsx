// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import {
  detectKeyStyle,
  KeyStyleScope,
  KgxUiProvider,
  Shortcut,
  shortcutWords,
  type KeyStyle,
} from '../../src/index.js';

let root: Root | undefined;
let place: HTMLElement | undefined;
afterEach(() => {
  act(() => root?.unmount());
  place?.remove();
});
function show(keys: string, style: KeyStyle): HTMLElement {
  place = document.body.appendChild(document.createElement('div'));
  root = createRoot(place);
  act(() =>
    root?.render(
      <KgxUiProvider design={mizu}>
        <KeyStyleScope style={style}>
          <Shortcut keys={keys} />
        </KeyStyleScope>
      </KgxUiProvider>,
    ),
  );
  return place;
}

describe('the keys beside a command', () => {
  it.each([
    ['⌘C', 'Command+C', 'Ctrl+C'],
    ['⇧⌘N', 'Shift+Command+N', 'Ctrl+Shift+N'],
    ['⌥⌘←', 'Alt+Command+Left', 'Ctrl+Alt+Left'],
    ['⌃⌘F', 'Control+Command+F', 'Super+Ctrl+F'],
    ['⌘+', 'Command++', 'Ctrl++'],
    ['⌫', 'Backspace', 'Backspace'],
    ['F5', 'F5', 'F5'],
    ['Super+Space', 'Super+Space', 'Super+Space'],
  ])('are read out: %s', (keys, command, control) => {
    expect(shortcutWords(keys, 'command')).toBe(command);
    expect(shortcutWords(keys, 'control')).toBe(control);
  });

  it('are drawn, so that no font has to have the signs', () => {
    const drawn = show('⇧⌘N', 'command');
    expect(drawn.querySelectorAll('svg')).toHaveLength(2);
    expect(drawn.textContent).toBe('N');
    expect(drawn.querySelector('[aria-label="Shift+Command+N"]')).toBeTruthy();
  });

  it('are words on a keyboard with Ctrl', () => {
    const drawn = show('⇧⌘N', 'control');
    expect(drawn.querySelectorAll('svg')).toHaveLength(0);
    expect(drawn.textContent).toBe('Ctrl+Shift+N');
  });

  it('go by the computer, unless the system says otherwise', () => {
    expect(detectKeyStyle({ process: { platform: 'darwin' } })).toBe('command');
    expect(detectKeyStyle({ process: { platform: 'linux' } })).toBe('control');
    expect(detectKeyStyle({ navigator: { platform: 'MacIntel' } })).toBe('command');
    expect(detectKeyStyle({ navigator: { platform: 'Win32' } })).toBe('control');
    const env = { KGX_KEY_STYLE: 'command' };
    expect(detectKeyStyle({ process: { platform: 'linux', env } })).toBe('command');
  });
});
