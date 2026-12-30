/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { it, expect, vi, afterEach, beforeEach } from 'vitest';
import { addSpace } from '@kgx/spaces';
import { DesktopShell } from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';
import { Slides } from '../../src/view/slides.js';
import { travelOf } from '../../src/gestures/travel.js';
import { poseAt, inverseFrame } from '../../src/gestures/motion.js';

const screen = {
  id: 'one',
  frame: { x: 0, y: 0, width: 1200, height: 800 },
  scale: 1,
  insets: { top: 32, left: 0, right: 0, bottom: 80 },
};
beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());
function setup(still = false) {
  const system = createMockSystem({ content: () => null, startMs: 0 });
  const shell = new DesktopShell(system.ports, [screen]);
  const slides = new Slides(shell);
  slides.still = still;
  slides.sync(shell.state().desktop);
  const travel = travelOf(shell);
  const stop = travel.bind(slides);
  const send = system.compositor.gesture;
  const swipe = (x: number, y: number) => send({ type: 'swipe', x, y });
  return { shell, slides, travel, send, swipe, stop };
}
it('moves windows before release, reverses and springs back on compositor cancellation', () => {
  const { shell, travel, send, swipe, stop } = setup();
  const frames: number[] = [];
  travel.watch(() => frames.push(travel.progress));
  send({ type: 'begin' });
  swipe(1, -117.5);
  expect(shell.state().view).toBe('overview');
  expect(frames.at(-1)).toBeCloseTo(0.5);
  swipe(0, 47);
  expect(travel.progress).toBeCloseTo(0.3);
  vi.advanceTimersByTime(800);
  expect(travel.progress).toBeCloseTo(0.3);
  send({ type: 'cancel' });
  vi.advanceTimersByTime(1600);
  expect(shell.state().view).toBe('desk');
  expect(frames.length).toBeGreaterThan(3);
  stop();
});
it('closes the app overview with the opposite direction and settles immediately with reduced motion', () => {
  const { shell, send, travel, swipe, stop } = setup(true);
  send({ type: 'begin' });
  swipe(0, 180);
  send({ type: 'end' });
  expect(shell.state().view).toBe('app-windows');
  send({ type: 'begin' });
  swipe(0, -141);
  expect(travel.progress).toBeCloseTo(0.4);
  send({ type: 'end' });
  expect(shell.state().view).toBe('desk');
  stop();
});
it('uses absolute pinch scale, restores an open launchpad on cancel and detaches listeners', () => {
  const { shell, travel, send, stop } = setup(true);
  send({ type: 'begin' });
  send({ type: 'pinch', scale: 0.78 });
  send({ type: 'pinch', scale: 0.78 });
  expect(travel.progress).toBeCloseTo(0.5);
  send({ type: 'pinch', scale: 0.65 });
  send({ type: 'end' });
  expect(shell.state().view).toBe('launchpad');
  send({ type: 'begin' });
  send({ type: 'pinch', scale: 1.36 });
  send({ type: 'cancel' });
  expect(shell.state().view).toBe('launchpad');
  send({ type: 'begin' });
  send({ type: 'pinch', scale: 1.36 });
  send({ type: 'end' });
  expect(shell.state().view).toBe('desk');
  stop();
  send({ type: 'begin' });
  send({ type: 'pinch', scale: 0.6 });
  expect(shell.state().view).toBe('desk');
});
it('does not treat a pause in an explicit horizontal gesture as a release', () => {
  const { shell, slides, send, swipe, stop } = setup(true);
  shell.act((state) => addSpace(state, 'one'));
  slides.sync(shell.state().desktop);
  const set = vi.fn();
  slides.layer('one', 'one', shell.state().desktop.current.one ?? '')({ set });
  send({ type: 'begin' });
  swipe(-600, 0);
  expect(set).toHaveBeenLastCalledWith({ x: -612 });
  vi.advanceTimersByTime(1000);
  expect(shell.state().desktop.current.one).not.toBe('space-2');
  send({ type: 'cancel' });
  expect(set).toHaveBeenLastCalledWith({ x: 0 });
  send({ type: 'begin' });
  swipe(-600, 0);
  send({ type: 'end' });
  expect(shell.state().desktop.current.one).toBe('space-2');
  stop();
});
it('maps a new window frame back to its visible origin and size', () => {
  const from = { x: 100, y: 80, width: 500, height: 200 };
  const to = { x: 600, y: 30, width: 600, height: 700 };
  const layer = inverseFrame(from, to);
  expect(layer.x + layer.scaleX * to.x).toBeCloseTo(from.x);
  expect(layer.y + layer.scaleY * to.y).toBeCloseTo(from.y);
  expect(layer.scaleY * to.height).toBeCloseTo(from.height);
  expect(
    poseAt({ x: 0, y: 0, scale: 1, opacity: 1 }, { x: 200, y: -80, scale: 0.5, opacity: 0 }, 0.5),
  ).toEqual({ x: 100, y: -40, scale: 0.75, opacity: 0.5 });
});

it('slides on a keyboard change and starts a return swipe at the new desktop', () => {
  const { shell, slides, send, swipe, stop } = setup();
  shell.act((state) => addSpace(state, 'one'));
  slides.sync(shell.state().desktop);
  const first = shell.state().desktop.current.one ?? '';
  const set = vi.fn();
  slides.layer('second', 'one', 'space-2')({ set });
  shell.command('space-right');
  slides.sync(shell.state().desktop);
  expect(slides.shown(shell.state().desktop, 'one')).toEqual([first, 'space-2']);
  expect(set).toHaveBeenLastCalledWith({ x: 1224 });
  vi.advanceTimersByTime(1800);
  expect(slides.shown(shell.state().desktop, 'one')).toEqual(['space-2']);
  send({ type: 'begin' });
  swipe(120, 0);
  const last = set.mock.lastCall?.[0];
  expect(last.x).toBeCloseTo(122.4);
  send({ type: 'cancel' });
  slides.stop();
  stop();
});

it('forwards horizontal swipes to Launchpad paging and vertical swipes to overview or desktop', () => {
  const { shell, travel, send, swipe, stop } = setup(true);
  const pan = vi.fn();
  const finish = vi.fn();
  const unbind = travel.bindLaunchpad({ pan, finish });
  shell.command('launchpad');
  expect(shell.state().view).toBe('launchpad');
  send({ type: 'begin' });
  swipe(-120, 0);
  expect(pan).toHaveBeenCalledWith(-120);
  send({ type: 'end' });
  expect(finish).toHaveBeenCalledWith(false);
  expect(shell.state().view).toBe('launchpad');
  send({ type: 'begin' });
  swipe(0, -80);
  send({ type: 'end' });
  expect(shell.state().view).toBe('overview');
  shell.command('launchpad');
  send({ type: 'begin' });
  swipe(0, 80);
  send({ type: 'end' });
  expect(shell.state().view).toBe('desk');
  unbind();
  stop();
});
