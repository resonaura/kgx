/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createBrowserMediaPrivacyMonitor } from '@kgx/desktop';
import {
  detectV4l2LoopbackDevice,
  openLinuxCameraFx,
  renderPipeWireVirtualCamConfig,
} from '../src/services/camfx/index.js';

let workDir: string;

beforeEach(async () => {
  workDir = await mkdtemp(join(tmpdir(), 'yuzu-camfx-test-'));
});

afterEach(() => rm(workDir, { recursive: true, force: true }));

describe('Linux yuzu-camfx (Virtual PipeWire Camera + v4l2loopback + Zero-Copy Bypass)', () => {
  it('detects optional v4l2loopback devices and renders pause-on-idle PipeWire virtual source config', () => {
    const dev = detectV4l2LoopbackDevice(
      (p) => p === '/sys/class/video4linux/video4/name',
      () => 'YuzuOS Virtual Loopback\n',
    );
    expect(dev).toBe('/dev/video4');

    const conf = renderPipeWireVirtualCamConfig({
      active: true,
      bypass: true,
      physicalDevice: '/dev/video0',
      v4l2LoopbackDevice: dev,
    });
    expect(conf).toContain('yuzu_virtual_camera');
    expect(conf).toContain('node.pause-on-idle = true');
    expect(conf).toContain('yuzu.camfx.bypass = true');
    expect(conf).toContain('/dev/video4');
  });

  it('persists per-app effects and stays in zero-copy bypass when all effects are OFF', async () => {
    const media = createBrowserMediaPrivacyMonitor();
    const statePath = join(workDir, 'effects.json');
    const confPath = join(workDir, '60-yuzu-camfx.conf');

    const camfx = openLinuxCameraFx({
      mediaPrivacy: media.port,
      statePath,
      confPath,
      v4l2LoopbackDevice: null,
    });

    try {
      expect(camfx.port.state().processing).toBe(false);

      camfx.port.updateEffects('com.resonaura.meet', {
        portrait: false,
        reactionsGestures: false,
      });

      const sid = await media.port.startStream!({
        kind: 'camera',
        client: 'com.resonaura.meet',
        appName: 'Yuzu Meet',
        real: false,
      });
      // All effects OFF -> bypass active, zero ONNX inference.
      expect(camfx.port.state().processing).toBe(false);
      expect(await readFile(confPath, 'utf8')).toContain('yuzu.camfx.bypass = true');

      // Turn ON Studio Light -> engages pipeline.
      camfx.port.updateEffects('com.resonaura.meet', {
        studioLight: true,
        studioLightIntensity: 0.7,
      });
      expect(camfx.port.state().processing).toBe(true);
      expect(await readFile(confPath, 'utf8')).toContain('yuzu.camfx.bypass = false');

      // Stop camera -> suspends immediately.
      if (sid) media.port.stopSession(sid);
      expect(camfx.port.state().processing).toBe(false);
    } finally {
      camfx.stop();
      media.dispose();
    }
  });
});
