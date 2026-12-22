/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Renders every component that has a KGX contract (button, card, input, checkbox, switch, dialog)
 * through an injected module set, so the same corpus runs against Haus (fixture capture) and
 * KazumiGX (comparison and theme tests).
 */

import type * as ReactNamespace from 'react';
import type { renderToStaticMarkup as RenderToStaticMarkup } from 'react-dom/server';
import type * as Ui from '../../src/index.js';
import type { NativeIrHostAdapter as NativeHost } from '@kgx/renderer-mobile/compilers';
import { moreCases, type MoreUi } from './more.js';

export interface KitModules {
  readonly React: typeof ReactNamespace;
  readonly renderToStaticMarkup: typeof RenderToStaticMarkup;
  readonly ui: Pick<
    typeof Ui,
    'KgxUiProvider' | 'Button' | 'Card' | 'Input' | 'Checkbox' | 'Switch' | 'Modal'
  > &
    MoreUi;
  readonly NativeIrHostAdapter: typeof NativeHost;
}

type Element = ReactNamespace.ReactElement;

/** Named component cases; each is rendered under several provider environments. */
export function kitCases(
  m: KitModules,
  smallSwitch: 'sm' | 'md' = 'sm',
): Readonly<Record<string, () => Element>> {
  const h = m.React.createElement;
  const { Button, Card, Input, Checkbox, Switch, Modal } = m.ui;
  const noop = () => undefined;
  return {
    'button-plain': () => h(Button, { id: 'b1' }, 'Plain'),
    'button-glass': () => h(Button, { id: 'b2', variant: 'glass' }, 'Glass'),
    'button-filled': () => h(Button, { id: 'b3', variant: 'filled', size: 'sm' }, 'Filled'),
    'button-destructive': () => h(Button, { id: 'b4', destructive: true }, 'Delete'),
    'button-loading': () => h(Button, { id: 'b5', variant: 'glass', loading: true }, 'Save'),
    'button-disabled': () => h(Button, { id: 'b6', disabled: true, size: 'md' }, 'Off'),
    'button-icon': () => h(Button, { id: 'b7', icon: h('i', null, '+'), 'aria-label': 'Add' }),
    'card-plain': () => h(Card, null, 'Plain card'),
    'card-glass': () => h(Card, { variant: 'glass', interactive: true, radiusPx: 16 }, 'Glass'),
    'input-basic': () => h(Input, { id: 'i1', placeholder: 'Name', defaultValue: 'Ada' }),
    'input-search': () =>
      h(Input, { id: 'i2', type: 'search', defaultValue: 'q', icon: h('i', null, 's') }),
    'input-disabled': () => h(Input, { id: 'i3', disabled: true, size: 'sm' }),
    'checkbox-off': () => h(Checkbox, { id: 'c1', 'aria-label': 'Off' }),
    'checkbox-on': () => h(Checkbox, { id: 'c2', checked: true, label: 'Notify', onChange: noop }),
    'checkbox-mixed': () => h(Checkbox, { id: 'c3', indeterminate: true, disabled: true }),
    'switch-off': () => h(Switch, { id: 's1', 'aria-label': 'Wi-Fi' }),
    'switch-on': () =>
      h(Switch, { id: 's2', checked: true, label: 'Bluetooth', description: 'On', onChange: noop }),
    'switch-disabled': () => h(Switch, { id: 's3', disabled: true, size: smallSwitch }),
    dialog: () =>
      h(
        Modal,
        { id: 'm1', open: true, title: 'Remove accessory?', footer: h(Button, null, 'OK') },
        'Body text',
      ),
    ...moreCases(m.React, m.ui),
  };
}

export interface KitEnvironment {
  readonly mode: 'dark' | 'light';
  readonly reducedTransparency?: boolean;
  readonly native?: boolean;
  /** Render with motion enabled (transitions present); otherwise reduced motion. */
  readonly motion?: boolean;
}

export const KIT_ENVIRONMENTS: Readonly<Record<string, KitEnvironment>> = {
  dark: { mode: 'dark' },
  light: { mode: 'light' },
  'dark-reduced': { mode: 'dark', reducedTransparency: true },
  'dark-native': { mode: 'dark', native: true },
  'light-motion': { mode: 'light', motion: true },
};

/**
 * Renders one case. `extra` is passed to the provider (KazumiGX uses it for `design`). Reduced
 * motion is on unless `env.motion`, so spring-driven components render a settled frame.
 */
export function renderCase(
  m: KitModules,
  element: () => Element,
  env: KitEnvironment,
  extra: Readonly<Record<string, unknown>> = {},
): string {
  const host = env.native ? new m.NativeIrHostAdapter() : undefined;
  const markup = m.renderToStaticMarkup(
    m.React.createElement(
      m.ui.KgxUiProvider,
      {
        mode: env.mode,
        reducedTransparency: env.reducedTransparency,
        viewport: { reducedMotion: !env.motion },
        ...(host ? { host } : {}),
        ...extra,
      },
      element(),
    ),
  );
  if (!host) return markup;
  return JSON.stringify(host.takeRecords());
}

/** Every case × environment, keyed `case@environment`. */
export function captureKit(m: KitModules, originalSizes = false): Record<string, string> {
  const out: Record<string, string> = {};
  // Compare the same physical sizes across the rename. The old 22pt switch
  // is now md, and the legacy defaults are the current lg controls.
  const large = new Set(['switch-on', 'switch-off']);
  for (const [name, element] of Object.entries(kitCases(m, originalSizes ? 'sm' : 'md'))) {
    const extra = !originalSizes && large.has(name) ? { controlSize: 'lg' } : {};
    for (const [envName, env] of Object.entries(KIT_ENVIRONMENTS)) {
      out[`${name}@${envName}`] = renderCase(m, element, env, extra);
    }
  }
  return out;
}
