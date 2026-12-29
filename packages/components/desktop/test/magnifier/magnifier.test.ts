/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { openOptics, type CameraFeed } from '../../src/core/optics/open.js';
import type { ScreenPicture, ScreenPort } from '../../src/core/screen/port.js';
import { cutPicture, turned } from '../../src/core/screen/scale.js';
import type { SpeechPort, SpeechState, Utterance } from '../../src/core/speech/port.js';
import { createValue } from '../../src/core/value.js';
import { filtered, PLAIN } from '../../src/programs/magnifier/model/filters.js';
import { FIRST_AIM, moved, seenOf, zoomed } from '../../src/programs/magnifier/model/view.js';
import { languageOfText, sentencesOf } from '../../src/programs/magnifier/reader.js';
import { MagnifierSession } from '../../src/programs/magnifier/session.js';

function picture(width: number, height: number, at: (x: number, y: number) => number) {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) {
      const value = at(x, y);
      pixels.set([value, value, value, 255], (y * width + x) * 4);
    }
  return { width, height, pixels } satisfies ScreenPicture;
}
const redOf = ({ pixels }: ScreenPicture): number[] => [...pixels].filter((_, at) => at % 4 === 0);

const noScreen: ScreenPort = {
  ...createValue({ access: 'closed', width: 0, height: 0, scale: 1, space: 'srgb' } as const),
  read: () => Promise.resolve(null),
  release: () => undefined,
};

function setup({ allowed = true } = {}) {
  const seen = picture(160, 80, (x) => x);
  const stop = vi.fn();
  let leave: () => void = () => undefined;
  const optics = openOptics(noScreen, {
    list: () => Promise.resolve([{ id: 'one', kind: 'camera' }]),
    start: (_, gone) => {
      leave = gone;
      const feed: CameraFeed = {
        width: 160,
        height: 80,
        look: (area, width, height) => cutPicture(seen, area, width, height),
        stop,
      };
      return Promise.resolve(allowed ? feed : null);
    },
  });
  const files = new Map<string, Uint8Array>();
  const said: Utterance[] = [];
  const speech: SpeechPort = {
    ...createValue<SpeechState>({
      voices: [
        { id: 'far', name: 'Far', language: 'en-CA', local: false },
        { id: 'near', name: 'Near', language: 'en-CA', local: true },
      ],
      speaking: false,
    }),
    speak: (what) => {
      said.push(what);
      return Promise.resolve(true);
    },
    stop: () => undefined,
  };
  let text = '';
  const store = { load: () => text, save: (next: string) => void (text = next) };
  const host = {
    optics,
    speech,
    files: {
      write: (name: string, bytes: Uint8Array) => {
        files.set(`/${name}`, bytes);
        return Promise.resolve(`/${name}`);
      },
      read: (path: string) => Promise.resolve(files.get(path) ?? null),
      open: vi.fn(),
    },
    text: {
      read: () =>
        Promise.resolve([
          { text: 'One line. And', place: { x: 0, y: 0, width: 100, height: 10 } },
          { text: 'another one.', place: { x: 0, y: 14, width: 90, height: 10 } },
        ]),
    },
    copy: vi.fn(),
    language: () => 'en-CA',
    now: () => new Date(2026, 11, 29, 15, 4, 5).getTime(),
  };
  const session = new MagnifierSession(host, store);
  session.measure({ width: 320, height: 160 });
  return { session, optics, stop, files, said, host, store, leave: () => leave() };
}
async function live(session: MagnifierSession): Promise<() => void> {
  await vi.waitFor(() => expect(session.optics.state().sources).toHaveLength(3));
  const end = session.show();
  await vi.waitFor(() => expect(session.optics.state().phase).toBe('live'));
  return end;
}

describe('where Magnifier looks', () => {
  const [size, stage] = [
    { width: 100, height: 50 },
    { width: 200, height: 200 },
  ];
  it('shows all of it first, and never leaves its edges', () => {
    const { area, on } = seenOf(size, stage, FIRST_AIM);
    expect(area).toEqual({ x: 0, y: 0, width: 100, height: 50 });
    expect(on).toMatchObject({ x: 0, y: 50, width: 200, height: 100 });
    const near = zoomed(size, stage, FIRST_AIM, 40);
    expect(near.zoom).toBe(15);
    const far = moved(size, stage, near, 9999, 9999);
    expect(seenOf(size, stage, far).area).toMatchObject({ x: 0, y: 0 });
  });
  it('keeps what is under the pointer there while it comes nearer', () => {
    const at = { x: 150, y: 100 };
    const under = (aim: typeof FIRST_AIM): number => {
      const { area, on } = seenOf(size, stage, aim);
      return area.x + ((at.x - on.x) / on.width) * area.width;
    };
    expect(under(zoomed(size, stage, FIRST_AIM, 4, at))).toBeCloseTo(under(FIRST_AIM), 0);
  });
});

describe('the pictures', () => {
  it('turn by quarters and come back', () => {
    const one = picture(3, 2, (x, y) => y * 3 + x);
    expect(redOf(turned(one, 1))).toEqual([3, 0, 4, 1, 5, 2]);
    expect(redOf(turned(turned(one, 3), 1))).toEqual(redOf(one));
  });
  it('are filtered', () => {
    const one = picture(2, 1, (x) => x * 255);
    expect(filtered(one, PLAIN, null)).toBe(one);
    expect(redOf(filtered(one, { ...PLAIN, invert: true }, null))).toEqual([255, 0]);
    const duo = { dark: [0, 0, 0], light: [255, 230, 0] } as const;
    const { pixels } = filtered(one, { ...PLAIN, tint: 'yellow' }, duo);
    // Dark writing on a light sheet or light on dark: the two colours are at its two ends.
    const ends = [Array.from(pixels.slice(0, 3)), Array.from(pixels.slice(4, 7))];
    expect(ends).toContainEqual([255, 230, 0]);
    expect(ends).toContainEqual([0, 0, 0]);
  });
});

describe('Magnifier', () => {
  it('turns the camera on with its window, and off without it', async () => {
    const { session, stop, optics } = setup();
    expect(stop).not.toHaveBeenCalled();
    const end = await live(session);
    expect(session.size()).toEqual({ width: 160, height: 80 });
    expect(optics.state().sources.map(({ kind }) => kind)).toEqual(['camera', 'desk', 'screen']);
    end();
    expect(stop).toHaveBeenCalledOnce();
    expect(optics.state().phase).toBe('shut');
  });
  it('says that the camera is not allowed, or that it has gone', async () => {
    const refused = setup({ allowed: false });
    await vi.waitFor(() => expect(refused.optics.state().sources).toHaveLength(3));
    refused.session.show();
    await vi.waitFor(() => expect(refused.optics.state().trouble).toBeDefined());
    const { session, leave } = setup();
    await live(session);
    leave();
    expect(session.optics.state().phase).toBe('shut');
  });
  it('holds a picture still', async () => {
    const { session } = setup();
    await live(session);
    session.hold();
    await vi.waitFor(() => expect(session.live).toBe(false));
    session.optics.close();
    expect((await session.paint('main', { width: 320, height: 160 }))?.picture.width).toBe(320);
    session.hold();
    expect(session.live).toBe(true);
  });
  it('takes pictures that open as they were seen, and are still there later', async () => {
    const { session, files, host, store } = setup();
    await live(session);
    session.zoom(3);
    session.filter({ gray: true });
    session.take();
    await vi.waitFor(() => expect(session.look.state().shots).toHaveLength(1));
    expect([...files.keys()]).toEqual(['/Magnifier 2026-12-29 15.04.05.png']);
    session.zoom(1);
    session.plain();
    const later = new MagnifierSession(host, store);
    later.measure({ width: 320, height: 160 });
    const [shot] = later.look.state().shots;
    if (!shot) throw new Error('It was not kept.');
    later.open(shot);
    await vi.waitFor(() => expect(later.view.state().shot).toBe(shot.path));
    expect(later.view.state().aim.zoom).toBe(3);
    expect(later.filters.gray).toBe(true);
    // The whole picture was taken, not only what was seen of it.
    expect(later.size()).toMatchObject({ width: 160, height: 80 });
    files.clear();
    later.forget(shot.path);
    expect(later.look.state().shots).toEqual([]);
  });
  it('reads what is written, sentence by sentence', async () => {
    const { session, said } = setup();
    await live(session);
    session.read();
    await vi.waitFor(() => expect(session.reader.state.state().phase).toBe('open'));
    expect(session.reader.text).toBe('One line. And another one.');
    await session.reader.aloud();
    expect(said.map(({ text, voice }) => [text, voice])).toEqual([
      ['One line.', 'near'],
      ['And another one.', 'near'],
    ]);
    expect(session.reader.state.state().spoken).toBeNull();
    session.read();
    expect(session.reader.state.state().phase).toBe('shut');
  });
});

describe('what is read aloud', () => {
  it('is told in the language that it is written in', () => {
    expect(languageOfText('Привет, мир', 'en-CA')).toBe('ru-RU');
    expect(languageOfText('Їжак і яблуко', 'en-CA')).toBe('uk-UA');
    expect(languageOfText('Hello', 'ru-RU')).toBe('en-US');
    expect(languageOfText('Hallo', 'de-DE')).toBe('de-DE');
  });
  it('has sentences', () => {
    const text = 'Costs 2.50 a day. Really?! Yes';
    expect(sentencesOf(text).map(({ from, to }) => text.slice(from, to))).toEqual([
      'Costs 2.50 a day.',
      'Really?!',
      'Yes',
    ]);
  });
});
