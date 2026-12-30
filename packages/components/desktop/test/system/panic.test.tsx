/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { Part, ShellGuard } from '../../src/system/panic/index.js';

let root: Root | undefined;
let page: HTMLElement;

function render(node: ReactNode): void {
  page = document.body.appendChild(document.createElement('div'));
  root = createRoot(page);
  act(() => root?.render(node));
}

function press(label: string): void {
  const button = [...page.querySelectorAll('button')].find((one) => one.textContent === label);
  act(() => button?.click());
}

let broken = false;
const Fragile = () => {
  if (broken) throw new Error('window is not defined');
  return <span>whole</span>;
};
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

afterEach(() => {
  act(() => root?.unmount());
  page.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
  broken = false;
});

it('takes away only the part that failed, and brings it back', () => {
  quiet();
  vi.useFakeTimers();
  broken = true;
  render(
    <>
      <Part name="Fragile">
        <Fragile />
      </Part>
      <span>beside</span>
    </>,
  );
  expect(page.textContent).not.toContain('whole');
  expect(page.textContent).toContain('beside');
  broken = false;
  act(() => void vi.advanceTimersByTime(3000));
  expect(page.textContent).toContain('whole');
});

it('shows a way out in place of a shell that failed', () => {
  quiet();
  const end = vi.fn();
  broken = true;
  render(
    <ShellGuard session={{ can: ['log-out', 'restart-shell'], end }}>
      <Fragile />
    </ShellGuard>,
  );
  press('Restart Shell');
  expect(end).toHaveBeenCalledWith('restart-shell');
  broken = false;
  press('Continue');
  expect(page.textContent).toContain('whole');
});

it('tells of a process that fell, once', () => {
  render(
    <ShellGuard fell>
      <Fragile />
    </ShellGuard>,
  );
  expect(page.textContent).toContain('The shell stopped unexpectedly');
  press('Continue');
  expect(page.textContent).toContain('whole');
});
