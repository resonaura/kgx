/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// @vitest-environment happy-dom

import * as React from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { mizu } from '@kgx/theme-mizu';
import { KgxUiProvider } from '@kgx/ui';
import {
  createMockTccProvider,
  permissionPromptCopy,
  PRIVACY_CATEGORIES,
  resolveTccServiceAlias,
  STORE_APP_NAME,
} from '../../src/index.js';
import {
  AppStoreApp,
  AppStoreSession,
  createMockCompatProvider,
  createMockStoreProvider,
  SoftwareUpdatePage,
} from '../../src/programs/index.js';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

const cleanup: (() => void)[] = [];
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  document.body.replaceChildren();
});

describe('Zero-Trust TCC, App Store, Wine/Proton Compat & Software Update', () => {
  it('enforces zero-trust defaults (no silently pre-granted system apps) and covers all 17 categories', () => {
    expect(STORE_APP_NAME).toBe('App Store');
    expect(PRIVACY_CATEGORIES.length).toBe(17);
    expect(PRIVACY_CATEGORIES.some((c) => c.id === 'speech-recognition')).toBe(true);
    expect(PRIVACY_CATEGORIES.some((c) => c.id === 'app-management')).toBe(true);
    expect(resolveTccServiceAlias('AppManagement')).toBe('app-management');
    expect(resolveTccServiceAlias('SpeechRecognition')).toBe('speech-recognition');
    expect(permissionPromptCopy('app-management', STORE_APP_NAME).title).toBe(
      '“App Store” would like to update or delete other applications.',
    );

    const tcc = createMockTccProvider();
    expect(tcc.state().entries).toEqual([]);
    expect(tcc.check('app-management', 'app-store')).toBe('unknown');
    expect(tcc.check('location', 'weather')).toBe('unknown');
    expect(tcc.check('speech-recognition', 'voice')).toBe('unknown');
    expect(tcc.check('photos', 'photos')).toBe('unknown');
  });

  it('gates App Store installs behind zero-trust App Management TCC prompt and supports NixOS snippets & reviews', async () => {
    const tcc = createMockTccProvider();
    const { store } = createMockStoreProvider({ initialDistro: 'nixos' });
    const compat = createMockCompatProvider({ privacy: tcc });
    const session = new AppStoreSession({ store, compat, privacy: tcc });
    await session.start();

    expect(session.state.state().distro?.family).toBe('nixos');
    expect(session.state.state().distro?.declarativeSafe).toBe(true);

    // First install attempt pauses on App Management prompt -> deny blocks install.
    const deniedInstall = session.installApp('com.spotify.Client', 'flatpak');
    const prompt1 = tcc.state().pendingPrompt;
    expect(prompt1?.service).toBe('app-management');
    expect(prompt1?.client).toBe('app-store');
    tcc.respond(prompt1!.id, { authValue: 'denied' });
    await deniedInstall;
    expect(session.state.state().apps.find((a) => a.id === 'com.spotify.Client')?.installed).toBe(
      false,
    );
    expect(session.state.state().error).toContain('App Management permission denied');

    // Grant App Management -> install succeeds and projects ~/Applications bundle.
    tcc.setPermission({
      service: 'app-management',
      client: 'app-store',
      authValue: 'allowed',
      authReason: 'user_set',
    });
    await session.installApp('com.spotify.Client', 'flatpak');
    const spotify = session.state.state().apps.find((a) => a.id === 'com.spotify.Client');
    expect(spotify?.installed).toBe(true);
    expect(spotify?.bundlePath).toBe('~/Applications/Spotify.app');

    // NixOS declarative snippet generation never mutates host config.
    const snip = await session.getNixSnippet(spotify!);
    expect(snip.flatpakSnippet).toContain('com.spotify.Client');
    expect(snip.configurationNixSnippet).toContain('spotify');

    // Channel switch (dev / beta / stable) and community review submission.
    await session.setChannel('beta');
    expect(session.state.state().channel).toBe('beta');
    await session.submitReview({
      appId: 'org.blender.Blender',
      author: 'Tester',
      rating: 5,
      summary: 'Native Vulkan speed',
      description: 'Runs great on YuzuOS.',
      version: '4.4.1',
    });
    const rev = session.state.state().reviewsByApp['org.blender.Blender'];
    expect(rev?.reviews.some((r) => r.summary === 'Native Vulkan speed')).toBe(true);
  });

  it('triggers TCC files:documents consent when launching a Windows .exe recipe via MockCompatProvider', async () => {
    const tcc = createMockTccProvider();
    const compat = createMockCompatProvider({ privacy: tcc });

    const inspected = await compat.inspectExe('/tmp/Adobe_Photoshop_2026_Setup.exe');
    expect(inspected.matchedRecipe?.id).toBe('adobe-creative-cloud');
    expect(inspected.matchedRecipe?.modes).toHaveLength(3);

    const launchPromise = compat.launchExe({
      path: '/tmp/Adobe_Photoshop_2026_Setup.exe',
      recipeId: 'adobe-creative-cloud',
      modeId: 'native-wine',
    });
    const prompt = tcc.state().pendingPrompt;
    expect(prompt?.service).toBe('files:documents');
    expect(prompt?.clientType).toBe('wine_prefix');
    tcc.respond(prompt!.id, { authValue: 'allowed' });

    const result = await launchPromise;
    expect(result.ok).toBe(true);
    expect(result.commandSummary).toContain('WINE_ADOBE_MSXML3_FIX=1');
    expect(result.prefix.bundlePath).toContain('~/Applications/');
  });

  it('renders AppStoreApp and SoftwareUpdatePage cleanly in Browser Testbench', async () => {
    const { store, softwareUpdates } = createMockStoreProvider({ initialDistro: 'nixos' });
    const compat = createMockCompatProvider();
    const session = new AppStoreSession({ store, compat });
    await session.start();

    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    cleanup.push(() => act(() => root.unmount()));

    const fakeWindow = {
      title: STORE_APP_NAME,
      width: 1080,
      height: 720,
      focused: true,
      controls: undefined,
      backdrop: undefined,
    };

    act(() => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark">
          <AppStoreApp window={fakeWindow} session={session} />
        </KgxUiProvider>,
      );
    });
    expect(host.textContent).toContain('Essential Creators');
    expect(host.textContent).toContain('Windows Classics');

    act(() => {
      root.render(
        <KgxUiProvider design={mizu} mode="dark">
          <SoftwareUpdatePage port={softwareUpdates} />
        </KgxUiProvider>,
      );
    });
    expect(host.textContent).toContain('Linux Kernel');
    expect(host.textContent).toContain('fwupd');
  });
});
