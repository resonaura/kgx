// @vitest-environment happy-dom
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from 'vitest';
import { QuitAndReopenSheet } from '../../src/privacy/prompt.js';
import { screen } from '../fixtures/screen.js';

it('asks on a frosted panel, not on clear glass', () => {
  const page = screen(
    <QuitAndReopenSheet appName="Camera" onLater={() => {}} onQuitAndReopen={() => {}} />,
  );
  const panel = page.root.querySelector<HTMLElement>('[role="alertdialog"] > *');
  expect(panel?.getAttribute('style')).toMatch(/blur\(40px\)/);
  expect(panel?.hasAttribute('data-kgx-shader')).toBe(false);
  page.close();
});
