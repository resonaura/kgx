/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { standardBytes, type ColorState } from '../../src/core/icc/port.js';
import { STANDARD_ENTRIES } from '../../src/core/icc/port.js';
import { Profile } from '../../src/core/icc/profile.js';
import { pageColors } from '../../src/programs/colorsync/page.js';
import { hullOf, lookFrom, placeOf, volumeOf } from '../../src/programs/colorsync/model/gamut.js';
import { hexOf, valuesOfHex } from '../../src/programs/colorsync/model/convert.js';
import { ColorSession, type ColorHost } from '../../src/programs/colorsync/session.js';
import { FilterBook } from '../../src/programs/filters/filter.js';

const made = (id: string): Uint8Array => {
  const bytes = standardBytes(id);
  if (!bytes) throw new Error(`There is no profile ${id}.`);
  return bytes;
};
/** One whose header has a wrong mark and whose padding is not empty. */
const spoiled = (): Uint8Array => {
  const bytes = made('srgb').slice();
  bytes[110] = 1;
  return bytes;
};
const missing = (): never => {
  throw new Error('It is not there.');
};
const store = () => {
  let text: string | null = null;
  return { load: () => text, save: (next: string) => void (text = next) };
};
function open(host: Partial<ColorHost> = {}, kept = store()) {
  vi.stubGlobal('window', {
    matchMedia: (query: string) => ({ matches: query.includes('p3') }),
  });
  const port = pageColors(kept);
  const session = new ColorSession(port, new FilterBook(), {
    copy: () => undefined,
    rest: () => Promise.resolve(),
    ...host,
  });
  return { session, port, kept };
}
/** A profile is read when it is first asked for. */
const ready = (session: ColorSession, ids: readonly string[]) =>
  vi.waitFor(() => {
    for (const id of ids) expect(session.profile(id)).toBeInstanceOf(Profile);
  });

describe('the calculator of colours', () => {
  it('turns numbers of one space into those of another', async () => {
    const { session } = open();
    await ready(session, ['srgb', 'p3', 'cmyk']);
    session.set({ values: [255, 0, 0] });
    expect(session.converted?.values.map(Math.round)).toEqual([54, 81, 70]);
    session.set({ to: { model: 'rgb', profile: 'p3' } });
    expect(session.converted?.values.map(Math.round)).toEqual([234, 51, 35]);
    session.set({ to: { model: 'hsl', profile: null } });
    expect(session.converted).toMatchObject({ outside: false });
    expect(session.converted?.values.map(Math.round)).toEqual([0, 100, 50]);
    // No press has this red.
    session.set({ to: { model: 'cmyk', profile: null } });
    expect(session.converted?.outside).toBe(true);
    expect(session.distance).toBeGreaterThan(6);
  });
  it('keeps the colour when its numbers are asked for in another way', async () => {
    const { session } = open();
    await ready(session, ['srgb', 'p3']);
    session.set({ values: [46, 134, 222] });
    const { lab } = session;
    session.setFrom({ model: 'lab' });
    session.setFrom({ model: 'hex', profile: 'p3' });
    session.lab?.forEach((one, at) => expect(one).toBeCloseTo(lab?.[at] ?? 0, 1));
    session.set({ to: { model: 'rgb', profile: 'srgb' } });
    session.swap();
    expect(session.view.state().values.map(Math.round)).toEqual([46, 134, 222]);
    session.setValue(0, 900);
    session.setValue(1, Number.NaN);
    expect(session.view.state().values.map(Math.round)).toEqual([255, 134, 222]);
  });
  it('reads what is typed as a hex colour', () => {
    expect(valuesOfHex('ff8000')?.map(Math.round)).toEqual([255, 128, 0]);
    expect(valuesOfHex('#ff80')).toBeNull();
    expect(hexOf([255, 128, 0])).toBe('#ff8000');
  });
});

describe('the profiles of a person', () => {
  it('are kept from one visit to the next, and can go', async () => {
    const { session, port, kept } = open({
      choose: () => Promise.resolve({ name: 'My.icc', bytes: spoiled() }),
    });
    await session.add();
    expect(session.shown).toMatchObject({ id: 'user-1', place: 'user', locked: false });
    const again = open({}, kept);
    expect(await again.port.read('user-1')).toEqual(spoiled());
    session.set({ held: 'user-1' });
    await session.remove(session.entry('user-1') ?? missing());
    expect(session.view.state()).toMatchObject({ held: null, profile: null });
    expect(port.state().profiles).toHaveLength(STANDARD_ENTRIES.length);
  });
  it('are not added when they are none', async () => {
    const bytes = new TextEncoder().encode('x'.repeat(300));
    const { session, port } = open({ choose: () => Promise.resolve({ name: 'x.icc', bytes }) });
    await expect(session.add()).rejects.toThrow('The profile is invalid.');
    expect(port.state().profiles).toHaveLength(STANDARD_ENTRIES.length);
  });
  it('are looked through and repaired by First Aid, one after another', async () => {
    const { session, port } = open();
    const id = await port.add('My', spoiled());
    await session.aid('verify');
    const last = () => session.view.state().aid?.entries.at(-1);
    expect(last()).toMatchObject({ id, findings: [{ fixed: false }, { fixed: false }] });
    expect(session.view.state().aid?.entries).toHaveLength(STANDARD_ENTRIES.length + 1);
    await session.aid('repair');
    expect(last()?.findings.every(({ fixed }) => fixed)).toBe(true);
    await session.aid('verify');
    expect(last()?.findings).toEqual([]);
    expect(session.view.state().aid?.done).toBe(true);
  });
  it('tell why one cannot be read', async () => {
    const state: ColorState = { profiles: STANDARD_ENTRIES, devices: [], reading: false };
    const { port } = open();
    const session = new ColorSession(
      { ...port, state: () => state, read: () => Promise.reject(new Error('gone')) },
      new FilterBook(),
      { copy: () => undefined, rest: () => Promise.resolve() },
    );
    await vi.waitFor(() => expect(session.profile('srgb')).toBe('gone'));
    await session.aid('verify');
    expect(session.view.state().aid?.entries[0]?.failed).toBe('gone');
  });
});

describe('the body of colours', () => {
  const hull = (id: string) => {
    const found = hullOf(new Profile(made(id)));
    if (!found) throw new Error('It has no colours.');
    return found;
  };
  it('is as large as others measure it', () => {
    // Published volumes in cubic steps of Lab are about 832 000, 1 210 000 and 1 860 000.
    expect(volumeOf(hull('srgb')) / 832_000).toBeCloseTo(1, 1);
    expect(volumeOf(hull('adobe')) / 1_210_000).toBeCloseTo(1, 1);
    expect(volumeOf(hull('rec2020')) / 1_860_000).toBeCloseTo(1, 1);
    expect(volumeOf(hull('cmyk'))).toBeLessThan(volumeOf(hull('srgb')));
    expect(hull('gray')).toMatchObject({ faces: [] });
  });
  it('stands with white above black in both rooms', () => {
    for (const plot of ['lab', 'xyy'] as const) {
      expect(placeOf([0, 0, 0], plot)[1]).toBeCloseTo(-1);
      expect(placeOf([100, 0, 0], plot)[1]).toBeCloseTo(1);
      expect(placeOf([100, 0, 0], plot)[0]).toBeCloseTo(0, 1);
    }
    const see = lookFrom({ turn: 0.4, tilt: 0.2, zoom: 1 }, 200, 100);
    expect(see([0, 1, 0]).top).toBeLessThan(see([0, -1, 0]).top);
    expect(see([0, 0, 0])).toMatchObject({ left: 100, top: 50 });
  });
});
