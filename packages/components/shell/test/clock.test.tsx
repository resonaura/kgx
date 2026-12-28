/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act, Profiler } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UNIFIED_ICON_SQUIRCLE_PATH } from '@kgx/icons';
import { rgba } from '@kgx/ir';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import { iconCorner } from '../src/parts.js';
import { AppIcon, ClockHands, turnOf, useClock, wallTime } from '../src/index.js';

const MINUTE = 60_000;
const hand = { length: 0.5, width: 0.05, color: rgba(0, 0, 0) };
const animate = vi.fn<(...values: readonly unknown[]) => { cancel: () => void }>(() => ({
  cancel: () => undefined,
}));
let box: HTMLElement;
let root: Root;

const show = (node: React.ReactElement, reducedMotion = false): void =>
  act(() =>
    root.render(
      <KgxUiProvider design={mizu} viewport={{ reducedMotion }}>
        {node}
      </KgxUiProvider>,
    ),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 24, 15, 30, 15));
  Reflect.set(HTMLElement.prototype, 'animate', animate);
  box = document.body.appendChild(document.createElement('div'));
  root = createRoot(box);
});
afterEach(() => {
  act(() => root.unmount());
  box.remove();
  Reflect.deleteProperty(HTMLElement.prototype, 'animate');
  animate.mockClear();
  vi.useRealTimers();
});

describe('the hands of a clock', () => {
  it('stand where the time is', () => {
    const wall = wallTime(new Date());
    expect(turnOf(wall, MINUTE)).toBe(90);
    expect(turnOf(wall, 60 * MINUTE)).toBeCloseTo(181.5);
    expect(turnOf(wall, 12 * 60 * MINUTE)).toBeCloseTo(105.125);
  });

  it('go round in one movement without steps', () => {
    show(<ClockHands hour={hand} minute={hand} second={hand} />);
    expect(animate).toHaveBeenCalledTimes(3);
    const [frames, options] = animate.mock.lastCall ?? [];
    expect(JSON.stringify(frames)).toContain('rotate(90deg)');
    expect(JSON.stringify(frames)).toContain('rotate(450deg)');
    expect(options).toMatchObject({ duration: MINUTE, easing: 'linear', iterations: Infinity });
    act(() => void vi.advanceTimersByTime(5000));
    expect(animate).toHaveBeenCalledTimes(3);
  });

  it('creep in small steps on a small dial, and need no animation there', () => {
    let commits = 0;
    show(
      <Profiler
        id="small-clock"
        onRender={() => {
          commits += 1;
        }}
      >
        <ClockHands hour={hand} minute={hand} second={hand} size={48} />
      </Profiler>,
    );
    const turn = (): number =>
      Number(
        /rotate\(([\d.]+)deg/.exec(
          box.querySelectorAll<HTMLElement>('[data-kgx-kind="clock-hand"]')[2]?.style.transform ??
            '',
        )?.[1],
      );
    const from = turn();
    const hands = box.querySelectorAll<HTMLElement>('[data-kgx-kind="clock-hand"]');
    expect(hands[2]?.style.willChange).toBe('transform');
    expect(hands[0]?.style.willChange).not.toBe('transform');
    expect(hands[1]?.style.willChange).not.toBe('transform');
    act(() => void vi.advanceTimersByTime(200));
    expect(turn() - from).toBeGreaterThan(0.5);
    expect(turn() - from).toBeLessThan(1.5);
    act(() => void vi.advanceTimersByTime(800));
    expect(turn() - from).toBeGreaterThan(5.5);
    expect(turn() - from).toBeLessThan(6.5);
    expect(commits).toBe(1);
    expect(animate).not.toHaveBeenCalled();
  });

  it('omits the second hand when not provided and ticks at 1 Hz instead of 16 Hz', () => {
    const spy = vi.spyOn(globalThis, 'setInterval');
    try {
      show(<ClockHands hour={hand} minute={hand} size={48} />);
      const hands = box.querySelectorAll<HTMLElement>('[data-kgx-kind="clock-hand"]');
      expect(hands).toHaveLength(2);
      expect(hands[0]?.style.willChange).not.toBe('transform');
      expect(hands[1]?.style.willChange).not.toBe('transform');
      const intervals = spy.mock.calls.map(([, ms]) => Number(ms));
      expect(intervals.every((ms) => ms >= 1000)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  it('start anew after the computer has slept', () => {
    show(<ClockHands hour={hand} minute={hand} second={hand} />);
    vi.setSystemTime(new Date(2026, 11, 24, 17, 0, 45));
    act(() => void vi.advanceTimersByTime(1000));
    expect(animate).toHaveBeenCalledTimes(6);
  });

  it('take a step a second for who wants no movement', () => {
    show(<ClockHands hour={hand} minute={hand} second={hand} />, true);
    const second = () => box.querySelectorAll<HTMLElement>('[data-kgx-kind="clock-hand"]')[2];
    expect(second()?.style.willChange).not.toBe('transform');
    expect(second()?.style.transform).toContain('rotate(90deg)');
    act(() => void vi.advanceTimersByTime(1010));
    expect(second()?.style.transform).toContain('rotate(96deg)');
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('the time in words', () => {
  function Words() {
    const now = useClock();
    return <span id="time">{`${now.getHours()}:${now.getMinutes()}`}</span>;
  }
  it('is right a second after a jump, and at the turn of a minute', () => {
    const words = () => box.querySelector('#time')?.textContent;
    show(<Words />);
    expect(words()).toBe('15:30');
    act(() => void vi.advanceTimersByTime(45_010));
    expect(words()).toBe('15:31');
    vi.setSystemTime(new Date(2026, 11, 25, 9, 5));
    act(() => void vi.advanceTimersByTime(1010));
    expect(words()).toBe('9:5');
  });

  it('shares a single timer across multiple mounted useClock subscribers', () => {
    const spy = vi.spyOn(globalThis, 'setTimeout');
    try {
      show(
        <>
          <Words />
          <Words />
          <Words />
          <Words />
        </>,
      );
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('an icon with more than a picture', () => {
  it('has glass below it and what is live above it', () => {
    const live = (size: number) => <span data-live={size} />;
    show(<AppIcon name="Clock" size={64} icon={{ src: 'data:,', glass: true, live }} />);
    expect(box.querySelector('[data-kgx-kind="icon-glass"]')).not.toBeNull();
    expect(box.querySelector('[data-live="64"]')).not.toBeNull();
    show(<AppIcon name="Clock" size={64} icon={{ src: 'data:,' }} />);
    expect(box.querySelector('[data-kgx-kind="icon-glass"]')).toBeNull();
  });

  it('clips icon glass to a custom silhouette when glassShape is given', () => {
    const maskSrc =
      'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%2F%3E';
    show(
      <AppIcon
        name="Trash"
        size={64}
        icon={{
          src: 'data:,',
          glass: true,
          rim: false,
          glassShape: {
            id: 'test.trash-glass.v1',
            wgsl: 'fn shade(input: ShaderInput) -> vec4<f32> { return sample_backdrop(input.uv); }',
            maskSrc,
          },
        }}
      />,
    );
    const plate = box.querySelector<HTMLElement>('[data-kgx-kind="icon-glass"]');
    expect(plate).not.toBeNull();
    expect(plate?.style.maskImage).toContain('data:image/svg+xml');
    expect(plate?.style.borderTopLeftRadius).toBe('');
    expect(box.querySelector('[data-kgx-kind="icon-rim"]')).toBeNull();
  });

  it('has the glass in the shape of the icon, at any size', () => {
    const live = (): React.ReactElement => <span />;
    for (const size of [24, 64, 240, 512]) {
      show(<AppIcon name="Clock" size={size} icon={{ src: 'data:,', glass: true, live }} />);
      const plate = box.querySelector<HTMLElement>('[data-kgx-kind="icon-glass"]');
      expect(Number.parseFloat(plate?.style.borderTopLeftRadius ?? '')).toBeCloseTo(
        iconCorner(size),
        1,
      );
    }
    // The corner of `corner-shape: superellipse(1.4)` on that of the icon, both 1024 wide.
    const radius = iconCorner(1024);
    const edge = 1024 * 0.95;
    const power = 2 ** 1.4;
    const outline = [...UNIFIED_ICON_SQUIRCLE_PATH.matchAll(/([\d.]+) ([\d.]+)/g)]
      .map(([, x, y]) => [Number(x), Number(y)] as const)
      .filter(([x, y]) => x > edge - radius && y > edge - radius);
    expect(outline.length).toBeGreaterThan(20);
    for (const [x, y] of outline) {
      const [across, down] = [x - (edge - radius), y - (edge - radius)];
      const reach = (across ** power + down ** power) ** (1 / power);
      expect(Math.abs(Math.hypot(across, down) * (radius / reach - 1))).toBeLessThan(6);
    }
  });
});
