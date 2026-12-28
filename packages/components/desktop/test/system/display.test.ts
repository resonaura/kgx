/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { pageDisplay } from '../../src/mocks/colors.js';
import { invertedColors } from '../../src/system/colors.js';

const root = document.documentElement;
const values = () =>
  document.querySelector('feColorMatrix')?.getAttribute('values')?.split(' ').map(Number);

it('makes the page darker and changes its colours, and leaves nothing behind', async () => {
  const display = pageDisplay();
  display.setBrightness(100);
  expect(root.style.filter).toBe('');
  display.setBrightness(0);
  await vi.waitFor(() => expect(values()?.[0]).toBe(0.25), 2000);
  expect(root.style.filter).toContain('url(');
  display.setColors(invertedColors(false));
  await vi.waitFor(() => expect(values()?.slice(0, 5)).toEqual([-0.25, 0, 0, 0, 0.25]), 2000);
  display.setBrightness(100);
  display.setColors(null);
  await vi.waitFor(() => expect(root.style.filter).toBe(''), 2000);
  expect(document.querySelectorAll('filter')).toHaveLength(1);
});
