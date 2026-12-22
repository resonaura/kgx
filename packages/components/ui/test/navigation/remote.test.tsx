// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KgxUiProvider,
  RemoteButton,
  RemotePanel,
  RemoteScope,
  RemoteSection,
  RemoteShell,
  RemoteStepper,
  RemoteTile,
} from '../../src/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

/** Places by id, because a test has no layout: [column, row] of cards that are 100 by 50. */
let places: Record<string, readonly [number, number]> = {};
let container: HTMLDivElement;
let root: Root;
const measure = HTMLElement.prototype.getBoundingClientRect;
beforeEach(() => {
  vi.useFakeTimers();
  HTMLElement.prototype.getBoundingClientRect = function () {
    const place = places[this.id];
    return place ? new DOMRect(place[0] * 120, place[1] * 70, 100, 50) : new DOMRect(0, 0, 0, 0);
  };
  HTMLElement.prototype.scrollIntoView = () => undefined;
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  HTMLElement.prototype.getBoundingClientRect = measure;
  vi.useRealTimers();
});

const show = async (node: React.ReactNode) =>
  act(async () =>
    root.render(
      <KgxUiProvider
        viewportWidth={960}
        viewportHeight={540}
        adaptive={{
          device: 'tv',
          input: { available: ['remote'], active: 'remote', hover: false },
        }}
      >
        {node}
      </KgxUiProvider>,
    ),
  );
const focused = () => document.activeElement?.id;
const key = async (name: string, options: KeyboardEventInit = {}, kind = 'keydown') =>
  act(async () => {
    const target = document.activeElement ?? document.body;
    const event = new KeyboardEvent(kind, {
      key: name,
      bubbles: true,
      cancelable: true,
      ...options,
    });
    target.dispatchEvent(event);
    // A browser clicks a button when Enter goes down, and again while it is held.
    if (kind === 'keydown' && name === 'Enter' && !event.defaultPrevented)
      (target as HTMLElement).click();
  });
const press = async (...names: string[]) => {
  for (const name of names) {
    await key(name);
    await key(name, {}, 'keyup');
  }
};

const tabs = [
  { value: 'home', label: 'Home' },
  { value: 'rooms', label: 'Rooms' },
];
const calls: string[] = [];

function App({ cards = ['a', 'b', 'c'] }: { readonly cards?: readonly string[] }) {
  const [tab, setTab] = React.useState('home');
  const [open, setOpen] = React.useState(false);
  return (
    <RemoteShell
      id="tv"
      tabsLabel="Pages"
      tabs={tabs}
      value={tab}
      onChange={(next) => {
        calls.push(`tab ${next}`);
        setTab(next);
      }}
      overlay={
        open && (
          <RemotePanel title="Lamp" onClose={() => setOpen(false)}>
            <RemoteButton id="on" label="On" onPress={() => calls.push('on')} />
            <RemoteStepper
              id="dim"
              label="Brightness"
              value={50}
              min={0}
              max={100}
              step={10}
              lessLabel="Less"
              moreLabel="More"
              onChange={(value) => calls.push(`dim ${value}`)}
            />
          </RemotePanel>
        )
      }
    >
      <RemoteSection title={tab}>
        {cards.map((card) => (
          <RemoteTile
            key={card}
            id={card}
            title={card}
            onPress={() => calls.push(`press ${card}`)}
            onHold={() => setOpen(true)}
          />
        ))}
      </RemoteSection>
    </RemoteShell>
  );
}

beforeEach(() => {
  calls.length = 0;
  places = {
    'tv-tab-home': [0, 0],
    'tv-tab-rooms': [1, 0],
    a: [0, 1],
    b: [1, 1],
    c: [0, 2],
    on: [6, 1],
    'dim-less': [6, 2],
    'dim-more': [7, 2],
  };
});

describe('an app that is used with a remote alone', () => {
  it('begins in the page, and walks it with the arrows', async () => {
    await show(<App />);
    expect(focused()).toBe('a');
    await press('ArrowRight');
    expect(focused()).toBe('b');
    await press('ArrowRight');
    expect(focused()).toBe('b');
    await press('ArrowLeft', 'ArrowDown');
    expect(focused()).toBe('c');
  });

  it('goes to the tab that is open, and shows another once the focus rests on it', async () => {
    await show(<App />);
    await press('ArrowRight', 'ArrowUp');
    expect(focused()).toBe('tv-tab-home');
    await press('ArrowRight');
    expect(focused()).toBe('tv-tab-rooms');
    expect(calls).toEqual([]);
    await act(async () => void vi.advanceTimersByTime(200));
    expect(calls).toEqual(['tab rooms']);
    await press('ArrowDown');
    expect(focused()).toBe('b');
  });

  it('goes from the page to its tab with Back, and leaves the next one to the system', async () => {
    await show(<App />);
    await press('Escape');
    expect(focused()).toBe('tv-tab-home');
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => void document.activeElement?.dispatchEvent(event));
    expect(event.defaultPrevented).toBe(false);
    expect(focused()).toBe('tv-tab-home');
  });

  it('presses once, however long the button is held', async () => {
    await show(<App />);
    await key('Enter');
    expect(calls).toEqual([]);
    await key('Enter', {}, 'keyup');
    expect(calls).toEqual(['press a']);
  });

  it('opens a panel on holding, stays inside, and comes back to the same card', async () => {
    await show(<App />);
    await press('ArrowRight');
    await key('Enter');
    await key('Enter', { repeat: true });
    await key('Enter', { repeat: true });
    expect(focused()).toBe('on');
    // The button is still held. That is not a press of what the focus came to.
    await key('Enter', { repeat: true });
    await key('Enter', {}, 'keyup');
    expect(calls).toEqual([]);
    await press('ArrowLeft', 'ArrowUp');
    expect(focused()).toBe('on');
    await press('Escape');
    expect(focused()).toBe('b');
  });

  it('steps a value while its button is held, and says each step', async () => {
    await show(<App />);
    await key('Enter');
    await key('Enter', { repeat: true });
    await key('Enter', {}, 'keyup');
    await press('ArrowDown', 'ArrowRight');
    expect(focused()).toBe('dim-more');
    await key('Enter');
    await key('Enter', { repeat: true });
    await key('Enter', { repeat: true });
    await key('Enter', {}, 'keyup');
    expect(calls).toEqual(['dim 60', 'dim 70', 'dim 80']);
    expect(container.querySelector('#dim')?.getAttribute('aria-valuenow')).toBe('80');
  });

  it('keeps the focus on its card when the cards change places', async () => {
    await show(<App />);
    await press('ArrowRight');
    await show(<App cards={['c', 'b', 'a']} />);
    expect(focused()).toBe('b');
  });

  it('gives the focus to the nearest card when its own is gone', async () => {
    await show(<App />);
    await press('ArrowRight');
    await show(<App cards={['a', 'c']} />);
    expect(focused()).toBe('a');
  });

  it('has the focus again after everything was off for a moment', async () => {
    const keys = (busy: boolean) => (
      <RemoteScope modal ariaLabel="Code">
        {['a', 'b'].map((id) => (
          <RemoteButton key={id} id={id} label={id} disabled={busy} onPress={() => undefined} />
        ))}
      </RemoteScope>
    );
    await show(keys(false));
    await press('ArrowRight');
    expect(focused()).toBe('b');
    await show(keys(true));
    await show(keys(false));
    expect(focused()).toBe('b');
  });

  it('says what a card is and does', async () => {
    await show(
      <RemoteTile id="a" title="Lamp" detail="On, 40%" active onPress={() => undefined} />,
    );
    const card = container.querySelector('#a');
    expect(card?.getAttribute('aria-label')).toBe('Lamp, On, 40%');
    expect(card?.getAttribute('aria-pressed')).toBe('true');
  });
});
