/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import {
  createBrowserPrivacyPort,
  Desktop,
  permissionPromptCopy,
  PRIVACY_CATEGORIES,
  resolveTccServiceAlias,
} from '../../src/index.js';
import { createMockSystem } from '../../src/mocks/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('Privacy TCC contracts & browser store', () => {
  it('covers all macOS Privacy & Security categories and macOS-exact copy', () => {
    expect(PRIVACY_CATEGORIES.length).toBeGreaterThanOrEqual(15);
    expect(permissionPromptCopy('camera', 'Yuzu Meet').title).toBe(
      '“Yuzu Meet” would like to access the camera.',
    );
    expect(permissionPromptCopy('screen-recording', 'OBS Studio').title).toBe(
      '“OBS Studio” would like to record this computer’s screen and audio.',
    );
    expect(resolveTccServiceAlias('ScreenRecording')).toBe('screen-recording');
    expect(resolveTccServiceAlias('FullDiskAccess')).toBe('full-disk-access');
  });

  it('prompts for unknown permissions, invokes onRevoke when denied, and renders standard vs elevated dialogs', async () => {
    const revoked: string[] = [];
    const opened: string[] = [];
    const privacy = createBrowserPrivacyPort({
      seed: [],
      onRevoke: (svc, client) => revoked.push(`${svc}:${client}`),
      onOpenCategoryInSettings: (cat, client) => opened.push(`${cat}:${client ?? ''}`),
    });

    const system = createMockSystem({ content: () => null });
    const ports = { ...system.ports, privacy };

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

    // Standard flow: Camera -> Allow
    let camPromise!: Promise<{ readonly authValue: string }>;
    act(() => {
      camPromise = privacy.request({
        service: 'camera',
        client: 'com.test.cam',
        clientType: 'bundle_id',
        appName: 'Test Cam',
        usageDescription: 'Needed for video calls.',
      });
    });

    expect(host.textContent).toContain('“Test Cam” would like to access the camera.');
    expect(host.textContent).toContain('Needed for video calls.');
    const allowBtn = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Allow');
    expect(allowBtn).toBeDefined();
    act(() => {
      allowBtn!.click();
    });

    expect(await camPromise).toEqual({ authValue: 'allowed' });
    expect(privacy.check('camera', 'com.test.cam')).toBe('allowed');

    // Revoking immediately calls onRevoke
    act(() => {
      privacy.setPermission({
        service: 'camera',
        client: 'com.test.cam',
        authValue: 'denied',
      });
    });
    expect(revoked).toContain('camera:com.test.cam');

    // Elevated flow: Screen Recording -> Open System Settings
    let screenPromise!: Promise<{ readonly authValue: string; readonly openSettings?: boolean }>;
    act(() => {
      screenPromise = privacy.request({
        service: 'screen-recording',
        client: 'com.test.rec',
        clientType: 'bundle_id',
        appName: 'Recorder',
      });
    });

    expect(host.textContent).toContain('Open System Settings');
    const settingsBtn = [...host.querySelectorAll('button')].find(
      (b) => b.textContent === 'Open System Settings',
    );
    expect(settingsBtn).toBeDefined();
    act(() => {
      settingsBtn!.click();
    });

    expect(await screenPromise).toEqual({ authValue: 'denied', openSettings: true });
    expect(opened).toEqual(['screen-recording:com.test.rec']);
  });
});
