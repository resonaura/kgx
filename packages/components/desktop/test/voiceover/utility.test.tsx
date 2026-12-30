/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import type { PackState, SpeechPort, SpeechState, VoicePack } from '../../src/index.js';
import { createValue } from '../../src/core/value.js';
import { UtilityApp, UtilitySession } from '../../src/programs/voiceover/index.js';
import { languageOf } from '../../src/programs/voiceover/pages/system.js';
import { VoiceOverStore } from '../../src/voiceover/index.js';
import { screen } from '../fixtures/screen.js';

const store = () => {
  let kept: string | null = null;
  return { load: () => kept, save: (text: string) => void (kept = text) };
};

function open() {
  const state = createValue<PackState>({ kind: 'absent' });
  const pack: VoicePack = {
    state: state.state,
    subscribe: state.subscribe,
    get: vi.fn(),
    cancel: vi.fn(),
    remove: vi.fn(),
  };
  const voices = [{ id: 'v', name: 'Yuzu', language: 'en', local: true }];
  const value = createValue<SpeechState>({ voices, speaking: false });
  const speak = vi.fn(async () => true);
  const speech: SpeechPort = {
    state: value.state,
    subscribe: value.subscribe,
    speak,
    stop: vi.fn(),
    pack,
  };
  const host = { speech, apps: () => [], save: async () => false, open: async () => null };
  const session = new UtilitySession(new VoiceOverStore(store()), host, store());
  const page = screen(<UtilityApp window={{ width: 760, height: 600 }} session={session} />);
  return { page, session, pack, state, speak };
}

it('finds a page by what stands on it', () => {
  const { page, session } = open();
  const field = document.querySelector<HTMLInputElement>('input[type="search"]');
  if (!field) throw new Error('there is no search');
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(
      field,
      'curtain',
    );
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(page.named('Visuals')).toBeDefined();
  expect(() => page.named('Navigation')).toThrow();
  page.key(field, 'Enter');
  expect(session.look.state().page).toBe('visuals');
  page.close();
});

it('gets the voice of the system only when it is asked to, and lets one try it', () => {
  const { page, session, pack, state, speak } = open();
  act(() => session.go('speech'));
  expect(pack.get).not.toHaveBeenCalled();
  page.click(page.named('Download'));
  expect(pack.get).toHaveBeenCalledTimes(1);
  act(() => state.set(() => ({ kind: 'getting', got: 0.5 })));
  expect(document.querySelector('[role="progressbar"]')).not.toBeNull();
  page.click(page.named('Cancel'));
  expect(pack.cancel).toHaveBeenCalledTimes(1);
  act(() => state.set(() => ({ kind: 'failed', reason: 'room' })));
  expect(page.root.textContent).toContain('There is not enough room on the disk.');
  act(() => state.set(() => ({ kind: 'here' })));
  expect(page.named('Remove')).toBeDefined();
  page.click(page.named('Listen'));
  expect(speak).toHaveBeenCalledWith(
    expect.objectContaining({ text: 'This is how VoiceOver speaks.' }),
  );
  page.close();
});

it('hears the language in the letters', () => {
  expect(languageOf('Привет', 'en-CA')).toBe('ru');
  expect(languageOf('Їжак', 'en-CA')).toBe('uk');
  expect(languageOf('Привіт', 'uk-UA')).toBe('uk-UA');
  expect(languageOf('Hello', 'ru-RU')).toBe('en');
  expect(languageOf('Bonjour', 'fr-FR')).toBe('fr-FR');
  expect(languageOf('', 'ru')).toBe('ru');
});
