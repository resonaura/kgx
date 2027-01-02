/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { buildBwrapCommand } from '../../src/apps/sandbox.js';
import { buildFlatpakOverrideArgs } from '../../src/services/privacy/flatpak-override.js';

describe('TCC OS-level enforcement (Flatpak live overrides & bwrap App Management)', () => {
  it('generates exact flatpak override --user flags for allow and deny transitions', () => {
    expect(buildFlatpakOverrideArgs('full-disk-access', 'org.blender.Blender', 'allowed')).toEqual([
      'override',
      '--user',
      '--filesystem=host',
      'org.blender.Blender',
    ]);
    expect(buildFlatpakOverrideArgs('full-disk-access', 'org.blender.Blender', 'denied')).toEqual([
      'override',
      '--user',
      '--nofilesystem=host',
      'org.blender.Blender',
    ]);
    expect(buildFlatpakOverrideArgs('app-management', 'org.example.Installer', 'allowed')).toEqual([
      'override',
      '--user',
      '--filesystem=~/Applications',
      'org.example.Installer',
    ]);
    expect(buildFlatpakOverrideArgs('camera', 'com.obsproject.Studio', 'denied')).toEqual([
      'override',
      '--user',
      '--nodevice=all',
      'com.obsproject.Studio',
    ]);
  });

  it('mounts ~/Applications read-only unless app-management is granted and shields yuzu-tccd DB', () => {
    const restricted = buildBwrapCommand({
      appId: 'com.kazumigx.yuzuos.app-store',
      command: ['/usr/bin/app-store'],
      home: '/home/alice',
      runtimeDir: '/run/user/1000',
      policy: { check: () => 'unknown' },
      exists: () => true,
    });
    const roIdx = restricted.indexOf('/home/alice/Applications');
    expect(roIdx).toBeGreaterThan(0);
    expect(restricted[roIdx - 1]).toBe('--ro-bind');

    const granted = buildBwrapCommand({
      appId: 'com.kazumigx.yuzuos.app-store',
      command: ['/usr/bin/app-store'],
      home: '/home/alice',
      runtimeDir: '/run/user/1000',
      policy: { check: (svc) => (svc === 'app-management' ? 'allowed' : 'denied') },
      exists: () => true,
    });
    const rwIdx = granted.indexOf('/home/alice/Applications');
    expect(rwIdx).toBeGreaterThan(0);
    expect(granted[rwIdx - 1]).toBe('--bind');

    const fda = buildBwrapCommand({
      appId: 'com.example.fda',
      command: ['/usr/bin/tool'],
      home: '/home/alice',
      runtimeDir: '/run/user/1000',
      policy: { check: (svc) => (svc === 'full-disk-access' ? 'allowed' : 'denied') },
      exists: () => true,
    });
    expect(fda).toContain('/home/alice/.local/share/yuzu-tccd');
    expect(fda).toContain('/home/alice/.local/share/yuzu/tcc');
  });
});
