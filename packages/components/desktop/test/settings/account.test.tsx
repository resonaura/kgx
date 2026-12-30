/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import * as React from 'react';
import { act } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createValue } from '../../src/core/value.js';
import type { BatteryPort } from '../../src/core/ports.js';
import { AccountPage, PeoplePage } from '../../src/settings/account/page.js';
import { accountName } from '../../src/settings/account/name.js';
import type { PeoplePort, PeopleState } from '../../src/settings/account/people.js';
import { AppleIntegration } from '../../src/settings/apple.js';
import { barsOf, BatteryPage } from '../../src/settings/battery.js';
import { APPLE, readAppleWishes, speaksWithApple } from '../../src/system/apple.js';
import { screen, type Screen } from '../fixtures/screen.js';

let page: Screen | undefined;
afterEach(() => {
  page?.close();
  page = undefined;
});
const open = (node: React.ReactElement): Screen => (page = screen(node));
const named = (name: string): HTMLElement => {
  const found = [...document.querySelectorAll<HTMLElement>('button,[role],[aria-label]')].find(
    (one) => one.getAttribute('aria-label') === name || one.textContent === name,
  );
  if (!found) throw new Error(`There is no ${name}`);
  return found;
};
const write = (name: string, value: string): void => {
  const field = named(name);
  if (!(field instanceof HTMLInputElement)) throw new Error(`${name} takes no text`);
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const wait = (): Promise<void> => act(async () => void (await Promise.resolve()));

function people(over: Partial<PeoplePort> = {}): PeoplePort {
  const state = createValue<PeopleState>({
    me: { id: 'mika', name: 'Mika', admin: true },
    others: [{ id: 'aoi', name: 'Aoi' }],
  });
  return {
    ...state,
    rename: vi.fn(async () => undefined),
    setPicture: vi.fn(async () => undefined),
    changePassword: vi.fn(async () => undefined),
    verify: async () => true,
    ...over,
  };
}

const managed = (asks: boolean) => ({
  asks,
  add: vi.fn(async () => undefined),
  change: vi.fn(async () => undefined),
  remove: vi.fn(async () => undefined),
});

describe('the account', () => {
  it('shows who it is, and leads to what belongs to it', () => {
    const go = vi.fn();
    const { root, click } = open(<AccountPage people={people()} go={go} />);
    expect(root.textContent).toContain('mika · Administrator');
    click(named('Apple Integration'));
    click(named('Internet Accounts'));
    expect(go.mock.calls).toEqual([['Apple Integration'], ['Internet Accounts']]);
  });

  it('takes a new name', async () => {
    const port = people();
    const { click } = open(<AccountPage people={port} go={() => undefined} />);
    click(named('Personal Information'));
    write('Display name', ' Mika Aoki ');
    click(named('Save'));
    await wait();
    expect(port.rename).toHaveBeenCalledWith('Mika Aoki');
  });

  it('asks for the new password twice, and says why it was refused', async () => {
    const port = people({
      changePassword: vi.fn(async () => {
        throw new Error('Incorrect password. Try again.');
      }),
    });
    const { click } = open(<AccountPage people={port} go={() => undefined} />);
    click(named('Sign-In & Security'));
    write('Current password', 'old');
    write('New password', 'one');
    write('Verify New Password', 'other');
    click(named('Save'));
    await wait();
    expect(document.body.textContent).toContain('The new passwords are not the same.');
    expect(port.changePassword).not.toHaveBeenCalled();
    write('Verify New Password', 'one');
    click(named('Save'));
    await wait();
    expect(port.changePassword).toHaveBeenCalledWith('old', 'one', '');
    expect(document.body.textContent).toContain('Incorrect password. Try again.');
  });

  it('lists everyone who may sign in', () => {
    const { root } = open(<PeoplePage people={people()} go={() => undefined} />);
    expect(root.textContent).toContain('Aoi');
    expect(root.textContent).toContain('Standard User');
    // Nothing is offered that cannot be done.
    expect(() => named('Add User…')).toThrow();
  });

  it('adds a person with a name of an account made from theirs', async () => {
    const manager = managed(true);
    const { click } = open(<PeoplePage people={people({ manager })} go={() => undefined} />);
    click(named('Add User…'));
    write('Full Name', 'Олена Щука');
    expect(named('Account name')).toHaveProperty('value', 'olenashchuka');
    write('New password', 'one');
    write('Verify New Password', 'two');
    write('Current password', 'mine');
    click(named('Add'));
    await wait();
    expect(document.body.textContent).toContain('The new passwords are not the same.');
    write('Verify New Password', 'one');
    click(named('Administrator'));
    click(named('Add'));
    await wait();
    expect(manager.add).toHaveBeenCalledWith(
      { id: 'olenashchuka', name: 'Олена Щука', password: 'one', admin: true },
      'mine',
    );
  });

  it('removes a person and keeps the files, where the system asks for the password itself', async () => {
    const manager = managed(false);
    const { click } = open(<PeoplePage people={people({ manager })} go={() => undefined} />);
    click(named('Remove Aoi?'));
    click(named('Remove'));
    await wait();
    expect(manager.remove).toHaveBeenCalledWith('aoi', true, '');
  });

  it('makes names of accounts that no one has yet', () => {
    expect(accountName('Zoë Müller')).toBe('zoemuller');
    expect(accountName('Aoi', ['aoi', 'aoi2'])).toBe('aoi3');
    expect(accountName('葵')).toBe('');
  });
});

describe('what speaks with Apple', () => {
  it('is off as a whole, or in part', () => {
    expect(speaksWithApple(APPLE, 'airplay')).toBe(true);
    expect(speaksWithApple({ ...APPLE, on: false }, 'airplay')).toBe(false);
    expect(speaksWithApple({ ...APPLE, findMy: false }, 'findMy')).toBe(false);
    expect(readAppleWishes({ on: 'no', airplay: false }, APPLE)).toEqual({
      ...APPLE,
      airplay: false,
    });
    expect(readAppleWishes(null, APPLE)).toEqual(APPLE);
  });

  it('changes one wish and leaves the others', () => {
    const change = vi.fn();
    const { click } = open(
      <AppleIntegration account={undefined} apple={APPLE} change={change} go={() => undefined} />,
    );
    const switches = document.querySelectorAll<HTMLElement>('[role=switch]');
    expect(switches).toHaveLength(6);
    const second = switches[1];
    if (second) click(second);
    expect(change).toHaveBeenCalledWith({ wishes: { apple: { ...APPLE, airplay: false } } });
  });
});

describe('the battery', () => {
  const port = (state: ReturnType<BatteryPort['state']>): BatteryPort => ({
    ...createValue(state),
    setLowPower: () => undefined,
  });
  it('keeps what was measured until the next time, and draws nothing before the first', () => {
    const points = [
      { at: 15, level: 80, charging: false },
      { at: 32, level: 90, charging: true },
    ];
    expect(barsOf(points, 50, 10, 5)).toEqual([
      { at: 0, level: null, charging: false },
      { at: 10, level: 80, charging: false },
      { at: 20, level: 80, charging: false },
      { at: 30, level: 90, charging: true },
      { at: 40, level: 90, charging: true },
    ]);
  });
  it('is honest about a computer without one, and leaves out what is not known', () => {
    expect(open(<BatteryPage port={null} />).root.textContent).toContain('has no battery');
    page?.close();
    const { root } = open(
      <BatteryPage port={port({ available: true, level: 64, charging: false, plugged: false })} />,
    );
    expect(root.textContent).toContain('64%');
    expect(root.textContent).not.toContain('Unavailable');
  });
});
