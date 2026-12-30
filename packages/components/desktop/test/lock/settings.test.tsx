/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act } from 'react';
import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import { MockDesktop, WebPlatformLockAdapter } from '../../src/mocks/index.js';
import { LockScreenController, type DesktopShell } from '../../src/index.js';
import { UserAccounts } from '../../src/lock/users.js';
import { webPeople } from '../../src/settings/account/people.js';
import { updateTimeLocale } from '../../src/locale/state.js';
import { screen, type Screen } from '../fixtures/screen.js';
let page: Screen;
let shell: DesktopShell;
let platform: WebPlatformLockAdapter;
let controller: LockScreenController;
const find = (name: string, scope: ParentNode = document) => {
  const found = [
    ...scope.querySelectorAll<HTMLElement>(
      'button,[role=button],[role=radio],[role=switch],[aria-label],[role=option],[role=tab]',
    ),
  ].find((e) => e.getAttribute('aria-label') === name || e.textContent === name);
  if (!found) throw Error('Missing ' + name);
  return found;
};
const tick = () => act(() => void vi.advanceTimersByTime(50));
function click(name: string, scope?: ParentNode) {
  page.click(find(name, scope));
  tick();
}
beforeEach(() => {
  vi.useFakeTimers();
  const data = new Map<string, string>([['os.lockscreen.first_unlock_done', 'true']]);
  platform = new WebPlatformLockAdapter({
    getItem: (k) => data.get(k) ?? null,
    setItem: (key, value) => data.set(key, value),
  });
  controller = new LockScreenController(platform);
  page = screen(
    <MockDesktop
      startMs={0}
      webLock={controller}
      onReady={(made) => {
        shell = made;
      }}
      screens={[{ id: 'main', frame: { x: 0, y: 0, width: 1280, height: 850 }, scale: 1 }]}
      pages={[
        {
          id: 'Users & Groups',
          label: 'Users & Groups',
          icon: 'users',
          people: webPeople(platform),
          content: <UserAccounts platform={platform} />,
        },
      ]}
    />,
  );
  act(() => shell.open('settings'));
  tick();
});
afterEach(() => {
  page?.close();
  vi.useRealTimers();
});
it('switches the language, hour cycle and zone live, with no hour cycle switch under Lock Screen', () => {
  click('Date & Time');
  const before = shell.state().wishes.timeLocale;
  click('24-hour time');
  expect(shell.state().wishes.timeLocale.is24HourTime).toBe(!before.is24HourTime);
  expect(shell.state().wishes.timeLocale.show24HourOnLockScreen).toBe(!before.is24HourTime);
  const timeLocale = updateTimeLocale(before, {
    preferredLanguages: ['ru', 'en'],
    autoTimeZone: false,
    timeZone: 'Asia/Tokyo',
    is24HourTime: true,
  });
  act(() => shell.wish({ timeLocale }));
  tick();
  expect(page.root.textContent).toContain('Дата и время');
  expect(page.root.textContent).toContain('Asia/Tokyo');
  click('Экран блокировки');
  const pane = page.all('[data-kgx-kind="settings-pane"]')[0];
  expect(pane.textContent).toContain('Показывать крупные часы');
  expect(pane.textContent).not.toContain('24-');
});
it('uses the actual glass button recipe in Appearance and follows system strength and reduced transparency', () => {
  click('Appearance');
  const sample = () => page.all('[data-kgx-kind="glass-preview"] button');
  expect(sample().length).toBeGreaterThanOrEqual(3);
  const style = () =>
    sample()
      .map((b) => b.style.backdropFilter)
      .join(',');
  const original = style();
  act(() => shell.wish({ strength: 1 }));
  tick();
  expect(style()).not.toEqual(original);
  act(() => shell.wish({ lock: { ...shell.state().wishes.lock, opaque: true } }));
  tick();
  expect(style()).not.toContain('blur(');
});
it('saves a palette emoji from the existing picker and uses it on both surfaces', () => {
  click('Account');
  click('Choose an Avatar');
  click('Emoji');
  const picker = page.all('[aria-label="Emoji Picker"]')[0];
  expect(picker).toBeTruthy();
  const emoji = [...picker.querySelectorAll<HTMLElement>('button,[role=button]')].find((b) =>
    /\p{Extended_Pictographic}/u.test(b.textContent ?? ''),
  );
  if (!emoji) throw Error('Emoji grid missing');
  page.click(emoji);
  click('Blue');
  click('Save');
  expect(platform.profile.state()).toMatchObject({
    art: { kind: 'emoji', text: emoji.textContent },
    color: 'hueBlue',
  });
  // The list has it small, and the page of the account large.
  expect(page.all('[data-art="emoji"][data-rim="true"]')).toHaveLength(2);
  act(() => controller.lock());
  tick();
  expect(
    page.all('[data-kgx-kind="lock-screen"] [data-art="emoji"][data-rim="true"]'),
  ).toHaveLength(1);
});
it('changes the selected shared input port from the locked status menu', () => {
  act(() => {
    shell.wish({ menu: { ...shell.state().wishes.menu, sources: ['us', 'ru'] } });
    controller.lock();
  });
  tick();
  expect(shell.ports.input.state().map((x) => x.id)).toEqual(['us', 'ru']);
  const status = page.all('[data-kgx-kind="lock-status"]')[0];
  click('Input Sources', status);
  click('Russian');
  expect(shell.ports.input.state().find((x) => x.selected)?.id).toBe('ru');
});
