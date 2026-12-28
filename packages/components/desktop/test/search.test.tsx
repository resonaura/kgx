/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { DesktopShell, SearchHit, SearchPort } from '../src/index.js';
import { MockDesktop } from '../src/mocks/index.js';
import { marked, partOf } from '../src/view/search/preview.js';
import { screen, type Screen } from './fixtures/screen.js';

let page: Screen;
let shell: DesktopShell;
let find: SearchPort['find'];
const chose = vi.fn();
const ran = vi.fn();

const hit = (title: string, group: string, more: Partial<SearchHit> = {}): SearchHit => ({
  id: title,
  group,
  title,
  icon: { name: 'file' },
  actions: [
    { id: 'open', label: 'Open', run: () => ran(`open ${title}`) },
    { id: 'copy', label: 'Copy', run: () => ran(`copy ${title}`) },
  ],
  ...more,
});
const wait = async (ms: number): Promise<void> =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const field = (): HTMLElement => page.named('Search', 'searchbox');
const type = (target: HTMLElement, text: string): void =>
  act(() => {
    if (!(target instanceof HTMLInputElement)) throw new Error('this is not a field');
    // React hears a change only when the value was set past its own setter.
    const { set } = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value') ?? {};
    set?.call(target, text);
    target.dispatchEvent(new Event('input', { bubbles: true }));
  });
const chosen = (): string | null | undefined =>
  page.all('[role="option"][aria-selected="true"]')[0]?.getAttribute('aria-label');

beforeEach(async () => {
  vi.useFakeTimers();
  chose.mockReset();
  ran.mockReset();
  find = async (_query, _signal, tell) =>
    tell([hit('Alpha', 'One'), hit('Beta', 'One'), hit('Gamma', 'Two')]);
  page = screen(
    <MockDesktop
      startMs={0}
      screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 800 }, scale: 1 }]}
      search={() => ({ find: (...asked) => find(...asked), chose })}
      onReady={(made) => {
        shell = made;
      }}
    />,
  );
  await wait(20);
  act(() => shell.set({ search: true }));
  await wait(20);
});
afterEach(() => {
  page.close();
  vi.useRealTimers();
});

it('goes through what was found with the arrows, and Enter does it', async () => {
  type(field(), 'a');
  await wait(100);
  expect(chosen()).toBe('Alpha');
  page.key(field(), 'ArrowUp');
  expect(chosen()).toBe('Gamma');
  page.key(field(), 'ArrowDown');
  page.key(field(), 'ArrowDown');
  expect(chosen()).toBe('Beta');
  page.key(field(), 'Enter');
  expect(ran.mock.calls).toEqual([['open Beta']]);
  expect(chose).toHaveBeenCalledWith('a', expect.objectContaining({ id: 'Beta' }));
  expect(shell.state().search).toBe(false);
});

it('shows the actions with Tab; Escape closes them first and the search after', async () => {
  type(field(), 'a');
  await wait(100);
  page.key(field(), 'Tab');
  page.key(field(), 'Escape');
  expect(shell.state().search).toBe(true);
  page.key(field(), 'Tab');
  page.key(field(), 'Enter');
  expect(ran.mock.calls).toEqual([['copy Alpha']]);
  act(() => shell.set({ search: true }));
  page.key(field(), 'Escape');
  expect(shell.state().search).toBe(false);
});

it('comes back and says why something did not work', async () => {
  const run = () => Promise.reject(new Error('The disk is full.'));
  find = async (_query, _signal, tell) =>
    tell([hit('Alpha', 'One', { actions: [{ id: 'x', label: 'Save', run }] })]);
  type(field(), 'a');
  await wait(100);
  page.key(field(), 'Enter');
  await wait(20);
  expect(shell.state().search).toBe(true);
  expect(document.body.textContent).toContain('The disk is full.');
});

it('keeps to what is chosen while more comes, and breaks off the search before', async () => {
  const signals: AbortSignal[] = [];
  let tell: (hits: readonly SearchHit[]) => void = () => undefined;
  find = async (_query, signal, told) => {
    signals.push(signal);
    tell = told;
  };
  type(field(), 'a');
  act(() => tell([hit('Alpha', 'One'), hit('Beta', 'One')]));
  page.key(field(), 'ArrowDown');
  act(() => tell([hit('First', 'One'), hit('Alpha', 'One'), hit('Beta', 'One')]));
  expect(chosen()).toBe('Beta');
  type(field(), 'ab');
  await wait(20);
  expect(signals.map(({ aborted }) => aborted).slice(-2)).toEqual([true, false]);
});

it('marks the words in a text, and cuts a long one around them', () => {
  expect(marked('One yuzu (big)', ['(big)', 'YUZU'])).toEqual([
    { text: 'One ', mark: false },
    { text: 'yuzu', mark: true },
    { text: ' ', mark: false },
    { text: '(big)', mark: true },
  ]);
  const long = `${'x '.repeat(3000)}needle ${'y '.repeat(3000)}`;
  expect(partOf(long, ['needle'])).toContain('needle');
  expect(partOf(long, ['needle']).length).toBeLessThan(1300);
});

it('starts compact and expands width smoothly when results appear', async () => {
  const spotlight = (): HTMLElement => {
    const el = document.querySelector<HTMLElement>('[data-kgx-kind="spotlight"]');
    if (!el) throw new Error('missing spotlight');
    return el;
  };
  expect(spotlight().style.maxWidth).toBe('420px');

  type(field(), 'a');
  await wait(400);
  expect(spotlight().style.maxWidth).toBe('780px');

  type(field(), '');
  await wait(400);
  expect(spotlight().style.maxWidth).toBe('420px');
});
