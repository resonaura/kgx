/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import {
  createBrowserMediaPrivacyMonitor,
  createBrowserPrivacyPort,
  Desktop,
} from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('Menu Bar Privacy Indicators & Control Center Banner', () => {
  it('merges Camera+Mic for same app into Green pill, shows Orange pill for mic-only app, Purple for screen, and 60s Recent Activity', async () => {
    const privacy = createBrowserPrivacyPort({
      seed: [
        {
          service: 'camera',
          client: 'com.resonaura.meet',
          clientType: 'bundle_id',
          authValue: 'allowed',
          authReason: 'user_consent',
          indirectObject: '',
          lastModifiedAt: Date.now(),
          expiresAt: null,
        },
        {
          service: 'microphone',
          client: 'com.resonaura.meet',
          clientType: 'bundle_id',
          authValue: 'allowed',
          authReason: 'user_consent',
          indirectObject: '',
          lastModifiedAt: Date.now(),
          expiresAt: null,
        },
        {
          service: 'microphone',
          client: 'com.discordapp.Discord',
          clientType: 'flatpak_id',
          authValue: 'allowed',
          authReason: 'user_consent',
          indirectObject: '',
          lastModifiedAt: Date.now(),
          expiresAt: null,
        },
        {
          service: 'screen-recording',
          client: 'com.obsproject.Studio',
          clientType: 'flatpak_id',
          authValue: 'allowed',
          authReason: 'user_set',
          indirectObject: '',
          lastModifiedAt: Date.now(),
          expiresAt: null,
        },
      ],
    });
    const monitor = createBrowserMediaPrivacyMonitor({ privacy, recentWindowMs: 60_000 });
    cleanup.push(() => monitor.dispose());

    const system = createMockSystem({ content: () => null });
    const ports = { ...system.ports, privacy, mediaPrivacy: monitor.port };

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanup.push(() => act(() => root.unmount()));

    act(() => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark">
          <Desktop
            ports={ports}
            screens={[{ id: 'main', scale: 1, frame: { x: 0, y: 0, width: 1280, height: 800 } }]}
          />
        </KgxUiProvider>,
      );
    });

    // Initially idle: no pills, no privacy dot.
    expect(host.querySelectorAll('[data-kgx-kind="privacy-menu-pill"]')).toHaveLength(0);
    expect(host.querySelector('[data-kgx-kind="privacy-dot"]')).toBeNull();

    // Start Yuzu Meet Camera + Mic -> single Green pill (with nested mic dot) + Green Control Center dot.
    let meetCamId: string | null = null;
    await act(async () => {
      meetCamId = await monitor.port.startStream!({
        kind: 'camera',
        client: 'com.resonaura.meet',
        appName: 'Yuzu Meet',
        real: false,
      });
      await monitor.port.startStream!({
        kind: 'microphone',
        client: 'com.resonaura.meet',
        appName: 'Yuzu Meet',
        real: false,
      });
    });

    const pills1 = [...host.querySelectorAll('[data-kgx-kind="privacy-menu-pill"]')];
    expect(pills1.map((el) => el.getAttribute('data-tone'))).toEqual(['green']);
    expect(host.querySelector('[data-kgx-kind="privacy-pill-mic-dot"]')).not.toBeNull();
    expect(host.querySelector('[data-kgx-kind="privacy-dot"]')?.getAttribute('data-tone')).toBe(
      'green',
    );

    // Add Discord Mic-Only + OBS Screen Share -> Green + Orange + Purple pills!
    await act(async () => {
      await monitor.port.startStream!({
        kind: 'microphone',
        client: 'com.discordapp.Discord',
        appName: 'Discord',
        real: false,
      });
      await monitor.port.startStream!({
        kind: 'screen',
        client: 'com.obsproject.Studio',
        appName: 'OBS Studio',
        real: false,
      });
    });

    const pills2 = [...host.querySelectorAll('[data-kgx-kind="privacy-menu-pill"]')];
    expect(pills2.map((el) => el.getAttribute('data-tone'))).toEqual(['green', 'orange', 'purple']);

    // Stopping Meet Camera moves it into Recent Activity Buffer, and promotes Orange dot (since mic is still active).
    act(() => {
      if (meetCamId) monitor.port.stopSession(meetCamId);
    });
    expect(monitor.port.state().recent.some((r) => r.client === 'com.resonaura.meet')).toBe(true);
    expect(host.querySelector('[data-kgx-kind="privacy-dot"]')?.getAttribute('data-tone')).toBe(
      'orange',
    );
  });
});
