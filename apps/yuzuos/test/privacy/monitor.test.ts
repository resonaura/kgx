/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  openLinuxMediaPrivacyMonitor,
  parsePipeWireCaptureSessions,
} from '../../src/services/privacy/index.js';

describe('Linux MediaPrivacyMonitor (PipeWire + /dev/video* + ScreenCast)', () => {
  it('parses running PipeWire camera, mic, and loopback nodes while ignoring internal virtual nodes', () => {
    const dump = JSON.stringify([
      {
        id: 10,
        type: 'PipeWire:Interface:Node',
        info: {
          state: 'idle',
          props: { 'media.class': 'Video/Source', 'node.name': 'v4l2_input.pci' },
        },
      },
      {
        id: 21,
        type: 'PipeWire:Interface:Node',
        info: {
          state: 'running',
          props: {
            'media.class': 'Stream/Input/Video',
            'application.id': 'com.resonaura.meet',
            'application.process.id': 4100,
            'node.description': 'Integrated Webcam',
          },
        },
      },
      {
        id: 22,
        type: 'PipeWire:Interface:Node',
        info: {
          state: 'running',
          props: {
            'media.class': 'Stream/Input/Audio',
            'application.name': 'Discord',
            'application.process.id': 4200,
          },
        },
      },
      {
        id: 23,
        type: 'PipeWire:Interface:Node',
        info: {
          state: 'running',
          props: {
            'media.class': 'Stream/Input/Audio',
            'node.name': 'yuzu_managed_mic_capture',
            'application.process.id': 100,
          },
        },
      },
    ]);

    const parsed = parsePipeWireCaptureSessions(dump, ({ appId, binary }) => ({
      client: appId ?? binary ?? 'unknown',
      appName: appId ?? binary ?? 'unknown',
    }));
    expect(parsed.cameraAvailable).toBe(true);
    expect(parsed.sessions).toHaveLength(2);
    expect(parsed.sessions[0]).toMatchObject({ kind: 'camera', client: 'com.resonaura.meet' });
    expect(parsed.sessions[1]).toMatchObject({ kind: 'microphone', client: 'Discord' });
  });

  it('merges /dev/video* fallback hits, ScreenCast sessions, and 60s Recent Activity buffer', async () => {
    let pwJson = '[]';
    let v4l2Open = true;
    const monitor = openLinuxMediaPrivacyMonitor({
      pwDump: async () => pwJson,
      pwDestroy: async () => undefined,
      watchPipeWire: () => () => undefined,
      scanV4l2: () => (v4l2Open ? [{ pid: 9001, comm: 'ffmpeg', device: '/dev/video0' }] : []),
      pollV4l2Ms: 60_000,
      recentWindowMs: 60_000,
    });

    try {
      await monitor.pollNow();
      expect(monitor.port.state().active).toHaveLength(1);
      expect(monitor.port.state().active[0]).toMatchObject({
        kind: 'camera',
        source: 'v4l2',
        deviceName: '/dev/video0',
      });

      monitor.registerScreenCast({
        id: 'sess-1',
        client: 'com.obsproject.Studio',
        appName: 'OBS Studio',
      });
      expect(monitor.port.state().active.some((s) => s.kind === 'screen')).toBe(true);

      // Closing legacy V4L2 app moves it into Recent Activity Buffer.
      v4l2Open = false;
      await monitor.pollNow();
      expect(monitor.port.state().active.some((s) => s.source === 'v4l2')).toBe(false);
      expect(monitor.port.state().recent[0]).toMatchObject({
        kind: 'camera',
        client: 'ffmpeg',
      });

      monitor.unregisterScreenCast('sess-1');
      expect(monitor.port.state().active).toHaveLength(0);
    } finally {
      monitor.stop();
    }
  });
});
