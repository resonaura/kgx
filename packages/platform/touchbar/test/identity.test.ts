/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  configureTouchBar,
  DEFAULT_TOUCH_BAR_IDENTITY,
  TouchBarController,
  touchBarIdentity,
} from '../src/index.js';
import { touchBarSocketPath } from '../src/desktop/path.js';
import { createTouchBarPanel } from '../src/linux/index.js';

const savedRuntimeDir = process.env.XDG_RUNTIME_DIR;
let runtimeDir = '';

beforeEach(async () => {
  runtimeDir = await mkdtemp(join(tmpdir(), 'kgx-touchbar-identity-'));
  process.env.XDG_RUNTIME_DIR = runtimeDir;
});

afterEach(async () => {
  configureTouchBar(undefined);
  if (savedRuntimeDir === undefined) delete process.env.XDG_RUNTIME_DIR;
  else process.env.XDG_RUNTIME_DIR = savedRuntimeDir;
  await rm(runtimeDir, { recursive: true, force: true });
});

describe('Touch Bar identity', () => {
  it('defaults to KazumiGX names', () => {
    expect(touchBarIdentity()).toEqual(DEFAULT_TOUCH_BAR_IDENTITY);
    expect(new TouchBarController().getSnapshot().title).toBe('KazumiGX');
    const uid = process.getuid?.();
    expect(touchBarSocketPath()).toBe(join(runtimeDir, `kgx-touchbar-${uid}`, 'control.sock'));
  });

  it('lets an app restore its own names (Haus keeps its socket directory)', () => {
    configureTouchBar({ namespace: 'haus', title: 'Haus' });
    const uid = process.getuid?.();
    expect(touchBarSocketPath()).toBe(join(runtimeDir, `haus-touchbar-${uid}`, 'control.sock'));

    const controller = new TouchBarController();
    expect(controller.getSnapshot().title).toBe('Haus');
    const unmount = controller.mount({ title: 'Lights', items: [] }, () => undefined);
    expect(controller.getSnapshot().title).toBe('Lights');
    unmount();
    expect(controller.getSnapshot().title).toBe('Haus');
  });

  it('rejects namespaces that are not plain directory names and over-long labels', () => {
    for (const namespace of ['', '../x', 'a/b', 'Haus', '.hidden', 'x'.repeat(33)]) {
      expect(() => configureTouchBar({ namespace })).toThrow('Invalid Touch Bar namespace');
    }
    expect(() => configureTouchBar({ title: 'x'.repeat(65) })).toThrow('Invalid Touch Bar title');
    expect(touchBarIdentity()).toEqual(DEFAULT_TOUCH_BAR_IDENTITY);
  });

  it('labels the inactive Linux panel with the configured text', () => {
    configureTouchBar({ inactiveLabel: 'Switch to Atelier' });
    const drm = { Box: 'div', Button: 'button', Text: 'span' } as never;
    // Server rendering runs no effects, so the panel never opens the socket.
    const Panel = createTouchBarPanel(React, drm, join(runtimeDir, 'unused.sock'));
    const html = renderToStaticMarkup(React.createElement(Panel, {}));
    expect(html).toContain('Switch to Atelier');
    expect(html).not.toContain('Haus');
  });

  it('shows the compositor fallback unchanged while no app context is active', () => {
    // Ported from Haus apps/desktop/test/touchbar/renderer.test.ts.
    const drm = { Box: 'div', Button: 'button', Text: 'span' } as never;
    const Panel = createTouchBarPanel(React, drm, join(runtimeDir, 'unused.sock'));
    const fallback = React.createElement('span', null, 'System controls');
    expect(renderToStaticMarkup(React.createElement(Panel, { fallback }))).toBe(
      '<span>System controls</span>',
    );
  });
});
