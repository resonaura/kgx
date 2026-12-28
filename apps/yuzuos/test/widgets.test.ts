/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createValue } from '@kgx/desktop';
import { createAppWidgetBridge } from '@kgx/desktop/widgets';
import type { Plain } from '@kgx/yuzu-host';
import { Hub } from '@kgx/yuzu-host/node';
import type { Program } from '@kgx/yuzu-registry';
import type { Registry, RegistryState } from '@kgx/yuzu-registry/node';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildBundle } from '../build/bundle.js';
import { openWidgets } from '../src/services/system/widgets.js';
import { openTexts } from '../src/services/texts.js';

const here = (rel: string): string => fileURLToPath(new URL(rel, import.meta.url));

function makeProgram(id: string, name: string, path: string): Program {
  return {
    id,
    name,
    keywords: [],
    categories: [],
    types: [],
    exec: '',
    terminal: false,
    path,
    origin: 'bundle',
    modified: 1,
    removable: true,
  };
}

describe('YuzuOS .app widgets lifecycle', () => {
  const cleanups: (() => Promise<void> | void)[] = [];

  afterEach(async () => {
    for (const fn of cleanups.splice(0).toReversed()) await fn();
  });

  it('packages Widgets/widgets.json into built .app bundles', async () => {
    const out = await mkdtemp(join(tmpdir(), 'yuzu-widget-bundle-'));
    cleanups.push(() => rm(out, { recursive: true, force: true }));

    const clockApp = await buildBundle({ source: here('../programs/clock'), out });
    const raw = await readFile(join(clockApp, 'Contents/Widgets/widgets.json'), 'utf8');
    const parsed = JSON.parse(raw) as { widgets: { id: string; appId: string }[] };
    expect(parsed.widgets[0]).toMatchObject({
      id: 'com.kazumigx.yuzuos.clock.world',
      appId: 'com.kazumigx.yuzuos.clock',
    });
  });

  it('lets apps manage their own widgets via IPC and purges widgets when an app is removed', async () => {
    const home = await mkdtemp(join(tmpdir(), 'yuzu-widget-home-'));
    cleanups.push(() => rm(home, { recursive: true, force: true }));

    const appId = 'com.example.timer';
    const otherAppId = 'com.example.other';
    const regState = createValue<RegistryState>({
      programs: [
        makeProgram(appId, 'Timer', join(home, 'Timer.app')),
        makeProgram(otherAppId, 'Other', join(home, 'Other.app')),
      ],
      strangers: [],
      broken: [],
    });
    const registry: Pick<Registry, 'state' | 'subscribe'> = {
      state: regState.state,
      subscribe: regState.subscribe,
    };

    const hub = new Hub({
      texts: openTexts({ load: () => null, save: () => undefined }, vi.fn()),
      apps: [],
      launch: () => undefined,
    });
    cleanups.push(() => hub.dispose());

    const widgets = openWidgets({
      env: { HOME: home, XDG_STATE_HOME: join(home, 'state'), XDG_DATA_HOME: join(home, 'data') },
      bundles: join(home, 'bundles'),
      hub,
      registry,
      report: vi.fn(),
    });
    cleanups.push(() => widgets.stop());

    const timerIpc = hub.services(appId).ipc;
    const otherIpc = hub.services(otherAppId).ipc;
    const timerBridge = createAppWidgetBridge({
      ipc: {
        send: (to, topic, data) => timerIpc.send(to, topic, data as Plain),
        on: (topic, listener) => timerIpc.on(topic, listener),
      },
    });
    const otherBridge = createAppWidgetBridge({
      ipc: {
        send: (to, topic, data) => otherIpc.send(to, topic, data as Plain),
        on: (topic, listener) => otherIpc.on(topic, listener),
      },
    });
    cleanups.push(() => {
      timerBridge.dispose();
      otherBridge.dispose();
    });

    await timerBridge.registerWidget({
      id: 'com.example.timer.countdown',
      appId: 'spoofed.app.id',
      appName: 'Timer',
      displayName: 'Countdown',
      description: 'Live countdown',
      supportedFamilies: ['small'],
      refreshPolicy: { intervalSeconds: 60, pushEnabled: true },
    });

    // Shell scopes the widget to the actual IPC sender (`appId`), ignoring any spoofed appId.
    const registered = widgets.port.providerOf('com.example.timer.countdown');
    expect(registered?.manifest.appId).toBe(appId);

    const placed = widgets.port.addWidget({
      widgetId: 'com.example.timer.countdown',
      family: 'small',
      surface: 'desktop',
    });
    expect(placed).not.toBeNull();

    // Another app cannot unregister Timer's widget.
    await otherBridge.unregisterWidget('com.example.timer.countdown', { purgeInstances: true });
    expect(widgets.port.providerOf('com.example.timer.countdown')).toBeDefined();
    expect(widgets.port.state().instances.some((i) => i.instanceId === placed!.instanceId)).toBe(
      true,
    );

    // Removing Timer.app from the registry removes both the widget definition and placed instances.
    regState.set((prev) => ({
      ...prev,
      programs: prev.programs.filter((p) => p.id !== appId),
    }));
    expect(widgets.port.providerOf('com.example.timer.countdown')).toBeUndefined();
    expect(widgets.port.state().instances.some((i) => i.instanceId === placed!.instanceId)).toBe(
      false,
    );
  });
});
