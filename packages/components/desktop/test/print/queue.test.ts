/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PagePrinting } from '../../src/programs/print/page/port.js';

const ticket = { copies: 2, paper: 'iso_a4_210x297mm', sides: 'one', color: true } as const;
const paper = (name: string) => ({ name, data: new Uint8Array(1200), sheets: 1 });
let port: PagePrinting;
let kept: string | null;
const store = {
  load: () => kept,
  save: (text: string) => {
    kept = text;
  },
};
const states = () => port.state().jobs.map(({ name, state }) => `${name} ${state}`);

beforeEach(() => {
  vi.useFakeTimers();
  kept = null;
  port = new PagePrinting('yuzu', store);
});
afterEach(() => {
  port.stop();
  vi.useRealTimers();
});

describe('the queue of a printer', () => {
  it('prints one after the other and uses its ink', async () => {
    const before = port.state().printers[0]?.supplies[0]?.level ?? 0;
    await port.submit('laser', paper('a'), ticket);
    await port.submit('laser', paper('b'), ticket);
    vi.advanceTimersByTime(600);
    expect(states()).toEqual(['a printing', 'b waiting']);
    vi.advanceTimersByTime(2000);
    expect(states()).toEqual(['b printing', 'a done']);
    vi.advanceTimersByTime(3000);
    expect(port.state().jobs.every(({ state, printed }) => state === 'done' && printed === 2)).toBe(
      true,
    );
    expect(port.state().printers[0]?.state).toBe('idle');
    expect(port.state().printers[0]?.supplies[0]?.level).toBeLessThan(before);
  });
  it('holds, reorders, cancels and prints again', async () => {
    await port.pause('laser');
    const [a, b, c] = [
      await port.submit('laser', paper('a'), ticket),
      await port.submit('laser', paper('b'), ticket),
      await port.submit('laser', paper('c'), ticket),
    ];
    await port.before(c, a);
    await port.hold(a);
    expect(states()).toEqual(['c waiting', 'a held', 'b waiting']);
    await port.cancel(b);
    await port.resume('laser');
    vi.advanceTimersByTime(4000);
    expect(states()).toEqual(['a held', 'c done', 'b canceled']);
    await port.again(b);
    expect(states()).toContain('b waiting');
    await port.cancel(c);
    expect(port.state().jobs.some(({ id }) => id === c)).toBe(false);
  });
  it('remembers its printers, and always has one that is usual', async () => {
    const looking = port.look();
    vi.advanceTimersByTime(1000);
    const [found] = await looking;
    if (!found) throw new Error('There is one to be found.');
    await port.add(found);
    await port.remove('laser');
    const again = new PagePrinting('yuzu', store).state().printers;
    expect(again.map(({ id }) => id)).toEqual(['inkjet', 'pocket']);
    expect(again.filter(({ standard }) => standard)).toHaveLength(1);
  });
});
