/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it } from 'vitest';
import { resolveColorToSrgb } from '@kgx/host';
import { colorToken, Theme } from '@kgx/ir';
import { mizu, mizuAccentSelection } from '@kgx/theme-mizu';
import {
  contrastWindowTheme,
  KgxUiProvider,
  KgxUiThemeScope,
  resolveWindowColors,
  useKgxUi,
} from '../../src/index.js';

it('lowers the dark surface floor with subtle dark-only sidebar/window hairlines and leaves light mode untouched', async () => {
  expect(contrastWindowTheme(Theme.default, 0)).toBe(Theme.default);
  const tint = colorToken('hueOrange');
  const palette = mizuAccentSelection(mizu, 'Blue', true);
  function Probe({ id }: { readonly id: string }) {
    const { theme } = useKgxUi();
    const roles = resolveWindowColors(theme);
    const content = resolveColorToSrgb(roles.content, theme);
    const surface = resolveColorToSrgb(theme.color('surface'), theme);
    const secondary = resolveColorToSrgb(theme.color('surfaceSecondary'), theme);
    const elevated = resolveColorToSrgb(theme.color('surfaceElevated'), theme);
    const edge = resolveColorToSrgb(theme.color('borderSubtle'), theme);
    const sidebarEdge = resolveColorToSrgb(roles.sidebarBorder, theme);
    const windowEdge = resolveColorToSrgb(roles.windowBorder, theme);
    return (
      <span
        data-probe={id}
        data-content={`${content[0]},${content[1]},${content[2]}`}
        data-surface={`${surface[0]},${surface[1]},${surface[2]}`}
        data-secondary={`${secondary[0]},${secondary[1]},${secondary[2]}`}
        data-elevated={`${elevated[0]},${elevated[1]},${elevated[2]}`}
        data-edge={edge[3].toFixed(3)}
        data-sidebar-edge={sidebarEdge[3].toFixed(3)}
        data-window-edge={windowEdge[3].toFixed(3)}
      />
    );
  }
  const parent = document.createElement('div');
  const root = createRoot(parent);
  await act(async () =>
    root.render(
      <KgxUiProvider design={mizu} designSelection={palette} mode="dark" windowTint={tint}>
        <KgxUiThemeScope mode="dark" windowTint={tint} contrast={0}>
          <Probe id="dark-0" />
        </KgxUiThemeScope>
        <KgxUiThemeScope mode="dark" windowTint={tint} contrast={0.5}>
          <Probe id="dark-50" />
        </KgxUiThemeScope>
        <KgxUiThemeScope mode="dark" windowTint={tint} contrast={1}>
          <Probe id="dark-100" />
        </KgxUiThemeScope>
        <KgxUiThemeScope mode="light" windowTint={tint} contrast={0}>
          <Probe id="light-0" />
        </KgxUiThemeScope>
        <KgxUiThemeScope mode="light" windowTint={tint} contrast={1}>
          <Probe id="light-100" />
        </KgxUiThemeScope>
      </KgxUiProvider>,
    ),
  );
  const read = (id: string) => {
    const el = parent.querySelector<HTMLElement>(`[data-probe="${id}"]`);
    if (!el) throw new Error(`missing probe ${id}`);
    return {
      content: el.dataset.content,
      surface: el.dataset.surface,
      secondary: el.dataset.secondary,
      elevated: el.dataset.elevated,
      edge: Number(el.dataset.edge),
      sidebarEdge: Number(el.dataset.sidebarEdge),
      windowEdge: Number(el.dataset.windowEdge),
    };
  };
  const luma = (rgb: string | undefined) =>
    (rgb ?? '0,0,0').split(',').reduce((sum, n) => sum + Number(n), 0);
  const saturation = (rgb: string | undefined) => {
    const ch = (rgb ?? '0,0,0').split(',').map(Number);
    const hi = Math.max(...ch);
    const lo = Math.min(...ch);
    return hi > 0 ? (hi - lo) / hi : 0;
  };

  const d0 = read('dark-0');
  const d50 = read('dark-50');
  const d100 = read('dark-100');
  const l0 = read('light-0');
  const l100 = read('light-100');

  // Explorer/window floor reaches pure black, while secondary/elevated layers stay distinct.
  expect(d100.content).toBe('0,0,0');
  expect(d100.surface).toBe('0,0,0');
  expect(luma(d100.secondary)).toBeGreaterThan(0);
  expect(luma(d100.secondary)).toBeLessThan(luma(d0.secondary));
  expect(luma(d100.elevated)).toBeGreaterThan(luma(d100.secondary));
  // Lowering brightness scales RGB proportionally so tinted surfaces never oversaturate.
  expect(saturation(d100.secondary)).toBeLessThanOrEqual(saturation(d0.secondary) + 0.05);
  // Generic borders stay untouched; sidebar & window hairlines fade in subtly with contrast.
  expect(d100.edge).toBe(d0.edge);
  expect(d0.sidebarEdge).toBe(0);
  expect(d50.sidebarEdge).toBeGreaterThan(0);
  expect(d100.sidebarEdge).toBeGreaterThan(d50.sidebarEdge);
  expect(d100.sidebarEdge).toBeLessThanOrEqual(0.1);
  expect(d50.windowEdge).toBeGreaterThan(d0.windowEdge);
  expect(d100.windowEdge).toBeGreaterThan(d50.windowEdge);
  expect(d100.windowEdge).toBeLessThanOrEqual(0.15);

  // Light mode is completely unaffected by contrast.
  expect(l100).toEqual(l0);
  expect(l100.sidebarEdge).toBe(0);
  await act(async () => root.unmount());
});
