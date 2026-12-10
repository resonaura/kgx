/*
 * KazumiGX — originally developed as part of Haus.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/*
 * Ported from Haus packages/ui/test/controls/lens-drag.test.ts @ 93580b8f. The KazumiGX drag case
 * ("drags and commits KazumiGX controls far outside bounds …") moves with the KazumiGX renderer package.
 */

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ShaderUniformValue } from '@kazumigx/ir';
import {
  Button,
  Checkbox,
  createHausUiTheme,
  Glass,
  HausUiProvider,
  LIQUID_GLASS_WGSL,
  NativeIrHostAdapter,
  Progress,
  RadioGroup,
  SegmentedControl,
  Switch,
  TabBar,
  Theme,
} from '../support/index.js';
import { switchMagneticPosition } from '../../src/primitives/kit/switch.js';
import { buildDomBoxProps } from '@kazumigx/renderer-dom/helpers';

const h = React.createElement;

function f32Uniform(
  uniforms: Readonly<Record<string, ShaderUniformValue>> | undefined,
  key: string,
): number | undefined {
  const entry = uniforms?.[key];
  return entry?.type === 'f32' ? entry.value : undefined;
}

describe('Liquid Glass subtle magnification, 8-rook edge supersampling, Switch refraction, and window-wide drag', () => {
  it('configures subtle optical zoom, zero blur, and 8-rook bevel supersampling on lenses', () => {
    expect(LIQUID_GLASS_WGSL).toContain('rook_offsets');
    expect(LIQUID_GLASS_WGSL).toContain('haus_bevel_disp');

    const readShaderUniforms = (element: React.ReactElement) => {
      const host = new NativeIrHostAdapter();
      renderToStaticMarkup(h(HausUiProvider, { mode: 'dark', host }, element));
      return host
        .takeRecords()
        .filter(
          (record) =>
            record.shaders[0]?.shaderId === 'haus.liquid-glass.v1' &&
            record.node.paint.shaderUniforms !== undefined,
        )
        .map((record) => record.node.paint.shaderUniforms!);
    };

    const segUniforms = readShaderUniforms(
      h(SegmentedControl, {
        value: 'day',
        items: [
          { value: 'day', label: 'Day' },
          { value: 'night', label: 'Night' },
        ],
      }),
    );
    expect(f32Uniform(segUniforms[0], 'blurRadius')).toBe(0);
    expect(f32Uniform(segUniforms[0], 'magnification')).toBe(1.06);

    const tabUniforms = readShaderUniforms(
      h(TabBar, {
        value: 'home',
        items: [
          { value: 'home', label: 'Home' },
          { value: 'rooms', label: 'Rooms' },
        ],
      }),
    );
    const tabLens = tabUniforms.find((u) => f32Uniform(u, 'blurRadius') === 0);
    expect(tabLens).toBeDefined();
    expect(f32Uniform(tabLens, 'magnification')).toBe(1.07);

    const switchUniforms = readShaderUniforms(h(Switch, { checked: true }));
    expect(f32Uniform(switchUniforms[0], 'blurRadius')).toBe(0);
    expect(f32Uniform(switchUniforms[0], 'magnification')).toBe(0.86);
    expect(f32Uniform(switchUniforms[0], 'refractionStrength')).toBe(0);
    expect(f32Uniform(switchUniforms[0], 'dispersion')).toBe(1.1);
    expect(f32Uniform(switchUniforms[0], 'bevelWidth')).toBe(6);
    expect(f32Uniform(switchUniforms[0], 'saturation')).toBe(1.05);
    expect(f32Uniform(switchUniforms[0], 'tintOpacity')).toBe(0);

    // Switch magnetic edge attraction grows stronger closer to either edge (0 or 1)
    expect(switchMagneticPosition(0)).toBe(0);
    expect(switchMagneticPosition(0.5)).toBe(0.5);
    expect(switchMagneticPosition(1)).toBe(1);
    const pull60 = switchMagneticPosition(0.6) - 0.6;
    const pull72 = switchMagneticPosition(0.72) - 0.72;
    const pull82 = switchMagneticPosition(0.82) - 0.82;
    expect(pull60).toBeGreaterThan(0);
    expect(pull72).toBeGreaterThan(pull60);
    expect(pull82).toBeGreaterThan(pull72);
    expect(switchMagneticPosition(0.28)).toBeCloseTo(1 - switchMagneticPosition(0.72), 6);

    const panelUniforms = readShaderUniforms(h(Glass, null, 'Frosted card'));
    expect(f32Uniform(panelUniforms[0], 'blurRadius')).toBeGreaterThan(0);
    expect(f32Uniform(panelUniforms[0], 'magnification')).toBe(1);
  });

  it('adapts colored controls to active theme and swaps SegmentedControl dark track/thumb while keeping light mode intact', () => {
    const hausDark = createHausUiTheme('dark', Theme.preset('haus'));
    const hausLight = createHausUiTheme('light', Theme.preset('haus'));
    const oceanDark = createHausUiTheme('dark', Theme.preset('ocean'));
    const warmLight = createHausUiTheme('light', Theme.preset('warm'));

    for (const themed of [hausDark, hausLight, oceanDark, warmLight]) {
      expect(themed.color('switchOn')).toEqual(themed.color('accent'));
      expect(themed.color('controlAccent')).toEqual(themed.color('accent'));
    }

    expect(hausDark.color('segmentThumb')).toEqual({
      kind: 'rgba',
      r: 255,
      g: 255,
      b: 255,
      a: 0.15,
    });
    expect(hausLight.color('segmentTrack')).toEqual({
      kind: 'rgba',
      r: 118,
      g: 118,
      b: 128,
      a: 0.12,
    });
    expect(hausLight.color('segmentThumb')).toEqual({ kind: 'rgba', r: 255, g: 255, b: 255, a: 1 });

    const segItems = [
      { value: 'system', label: 'System' },
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' },
    ] as const;

    const darkOnlySegHtml = renderToStaticMarkup(
      h(HausUiProvider, { mode: 'dark' }, h(SegmentedControl, { value: 'dark', items: segItems })),
    );
    expect(darkOnlySegHtml).toContain('linear-gradient(155deg');
    expect(darkOnlySegHtml).toContain('rgba(255, 255, 255, 0.15)');
    expect(darkOnlySegHtml.match(/data-haus-glass-rim="pill"/g)).toHaveLength(2);

    const darkKitHtml = renderToStaticMarkup(
      h(
        HausUiProvider,
        { mode: 'dark' },
        h(Checkbox, { checked: true, label: 'Notifications' }),
        h(RadioGroup, { value: 'a', items: [{ value: 'a', label: 'Auto' }] }),
        h(Progress, { value: 0.6 }),
        h(Button, { variant: 'filled' }, 'Apply'),
      ),
    );
    expect(darkKitHtml).toContain('Notifications');

    const lightSegHtml = renderToStaticMarkup(
      h(
        HausUiProvider,
        { mode: 'light' },
        h(SegmentedControl, { value: 'light', items: segItems }),
      ),
    );
    expect(lightSegHtml).toContain('rgba(118, 118, 128, 0.12)');
    expect(lightSegHtml).toContain('rgb(255, 255, 255)');
    expect(lightSegHtml.match(/data-haus-glass-rim="pill"/g)).toHaveLength(1);
  });

  it('tracks DOM box drags across window and commits release outside element bounds without mouseleave cancel', () => {
    const windowTarget = new EventTarget();
    const prevWindow = Reflect.get(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', {
      value: windowTarget,
      configurable: true,
      writable: true,
    });
    try {
      const moves: Array<[number, number]> = [];
      const ups: Array<[number, number]> = [];
      const cancels = vi.fn();
      const domProps = buildDomBoxProps(
        {
          onPointerDownEvent: (event) => event.setPointerCapture(),
          onPointerMoveEvent: (event) => moves.push([event.clientX, event.clientY]),
          onPointerUpEvent: (event) => ups.push([event.clientX, event.clientY]),
          onPointerCancel: cancels,
        },
        {},
        undefined,
      );

      const targetRect = {
        left: 20,
        top: 20,
        right: 120,
        bottom: 52,
        width: 100,
        height: 32,
        x: 20,
        y: 20,
        toJSON: () => ({}),
      };
      const fakeElement = {
        getBoundingClientRect: () => targetRect,
      };

      const onPointerDown = domProps.onPointerDown as (e: Record<string, unknown>) => void;
      const onMouseLeave = domProps.onMouseLeave as (() => void) | undefined;

      onPointerDown({
        pointerId: 7,
        clientX: 40,
        clientY: 36,
        button: 0,
        buttons: 1,
        currentTarget: fakeElement,
        preventDefault: () => undefined,
        stopPropagation: () => undefined,
      });

      onMouseLeave?.();
      expect(cancels).not.toHaveBeenCalled();

      const makeWindowPointerEvent = (type: string, clientX: number, clientY: number) =>
        Object.assign(new Event(type), {
          pointerId: 7,
          clientX,
          clientY,
          button: 0,
          buttons: type === 'pointerup' ? 0 : 1,
        });

      windowTarget.dispatchEvent(makeWindowPointerEvent('pointermove', 380, 420));
      expect(moves).toEqual([[380, 420]]);

      windowTarget.dispatchEvent(makeWindowPointerEvent('pointerup', 410, 460));
      expect(ups).toEqual([[410, 460]]);
      expect(cancels).not.toHaveBeenCalled();

      windowTarget.dispatchEvent(makeWindowPointerEvent('pointermove', 500, 500));
      expect(moves).toEqual([[380, 420]]);
    } finally {
      if (prevWindow === undefined) {
        Reflect.deleteProperty(globalThis, 'window');
      } else {
        Object.defineProperty(globalThis, 'window', {
          value: prevWindow,
          configurable: true,
          writable: true,
        });
      }
    }
  });
});
