/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { WISHES } from '../../src/core/wishes.js';
import {
  bytes,
  fact,
  group,
  InfoSession,
  phrase,
  SECTIONS,
  single,
  wordsOf,
  type InfoTable,
  type SectionId,
} from '../../src/programs/sysinfo/index.js';

const wordsIn = (language: string) =>
  wordsOf({ ...WISHES.timeLocale, preferredLanguages: [language] });
const TABLE: InfoTable = {
  columns: [{ id: 'size', label: 'Size', width: 90 }],
  items: [
    { id: 'b', name: 'beta', cells: { size: { bytes: 3000 } }, facts: fact('Size', bytes(3000)) },
    { id: 'a', name: 'Alpha', cells: { size: { bytes: 20 } }, facts: [] },
    { id: 'c', name: 'gamma', cells: { size: { bytes: 500 } }, facts: [] },
  ],
};
function open(read: (section: SectionId) => Promise<InfoTable>) {
  const saved: [string, string][] = [];
  const copy = vi.fn();
  const session = new InfoSession(
    { read },
    { copy, save: async (name, text) => void saved.push([name, text]) },
  );
  return { session, saved, copy };
}
const names = (session: InfoSession) => session.items.map(({ id }) => id).join('');

describe('the report of the system', () => {
  it('has no line for what is not known, and tells what is off', () => {
    expect(fact('Size', undefined)).toEqual([]);
    expect(fact('Size', '')).toEqual([]);
    expect(group('Memory', fact('Size', undefined))).toEqual([]);
    expect(fact('Size', 0)).toHaveLength(1);
    expect(fact('Enabled', false)).toHaveLength(1);
  });
  it('sorts by amounts and by names, back and to how it was', async () => {
    const { session } = open(() => Promise.resolve(TABLE));
    session.go('memory');
    await vi.waitFor(() => expect(names(session)).toBe('bac'));
    session.sortBy('size');
    expect(names(session)).toBe('acb');
    session.sortBy('size');
    expect(names(session)).toBe('bca');
    session.sortBy('size');
    expect(names(session)).toBe('bac');
    session.sortBy('name');
    expect(names(session)).toBe('abc');
  });
  it('finds, goes with the arrows, and copies what is chosen', async () => {
    const { session, copy } = open(() => Promise.resolve(TABLE));
    session.go('memory');
    await vi.waitFor(() => expect(session.items).toHaveLength(3));
    session.set({ query: 'AL' });
    expect(names(session)).toBe('a');
    session.set({ query: '' });
    session.step(1);
    expect(session.item?.id).toBe('a');
    session.step(9);
    expect(session.item?.id).toBe('c');
    session.copy(wordsIn('en-US'));
    expect(copy).toHaveBeenCalledWith(expect.stringContaining('gamma'));
  });
  it('is asked once for a section, and again after a refresh', async () => {
    const read = vi.fn(() => Promise.resolve(TABLE));
    const { session } = open(read);
    session.go('usb');
    session.go('usb');
    await vi.waitFor(() => expect(session.table).toBe(TABLE));
    session.go('usb');
    expect(read).toHaveBeenCalledTimes(1);
    session.refresh();
    expect(session.table).toBeUndefined();
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  });
  it('saves every section for programs, though one cannot be read', async () => {
    const { session, saved } = open((section) =>
      section === 'pci' ? Promise.reject(new Error('no')) : Promise.resolve(TABLE),
    );
    await session.export('data', wordsIn('ru'));
    const [[name = '', text = ''] = []] = saved;
    expect(name).toBe('System Report.spx');
    const report: unknown = JSON.parse(text);
    expect(report).toMatchObject({
      format: 'com.kazumigx.yuzuos.system-report',
      sections: SECTIONS.map((id) => ({ id })),
    });
    expect(report).toMatchObject({
      sections: expect.arrayContaining([
        expect.objectContaining({
          id: 'memory',
          name: 'Memory',
          items: expect.arrayContaining([
            { name: 'beta', size: 3000, facts: [{ name: 'Size', value: 3000 }] },
          ]),
        }),
        expect.objectContaining({ id: 'pci', items: [] }),
      ]),
    });
  });
  it('saves text in the language of the person', async () => {
    const { session, saved } = open(() =>
      Promise.resolve(single(phrase('Hardware Overview'), fact('Size', bytes(1024)))),
    );
    await session.export('text', wordsIn('ru'));
    expect(saved[0]?.[1]).toMatch(/Память:[^]*Размер: /);
  });
  it('says when a report was not saved', async () => {
    const session = new InfoSession(
      { read: () => Promise.resolve(TABLE) },
      { copy: () => undefined, save: () => Promise.reject(new Error('The disk is full.')) },
    );
    await session.export('data', wordsIn('en-US'));
    expect(session.view.state()).toMatchObject({ trouble: 'The disk is full.', exporting: false });
  });
});
