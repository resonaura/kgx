/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import {
  createPwMonRelevanceFilter,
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

  it('ignores transient PipeWire Client events from pw-dump and only triggers on Node/Link events', () => {
    const isRelevant = createPwMonRelevanceFilter();
    const clientChurn = [
      'added:',
      '\tid: 501',
      '\ttype: PipeWire:Interface:Client (version 3)',
      '\t\tapplication.name = "pw-dump"',
      'removed:',
      '\tid: 501',
      '\ttype: PipeWire:Interface:Client (version 3)',
      '\t\tapplication.name = "pw-dump"',
      '',
    ].join('\n');
    expect(isRelevant(clientChurn)).toBe(false);

    const nodeAdded = [
      'added:',
      '\tid: 77',
      '\ttype: PipeWire:Interface:Node (version 3)',
      '\t\tmedia.class = "Stream/Input/Audio"',
      '',
    ].join('\n');
    expect(isRelevant(nodeAdded)).toBe(true);

    // Removal of a tracked Node triggers even if pw-mon omits `type:` on removal.
    expect(isRelevant('removed:\n\tid: 77\n')).toBe(true);
    // Subsequent Client chatter still ignored.
    expect(isRelevant(clientChurn)).toBe(false);
  });

  it('resumes event-driven and periodic PipeWire checks after a manual poll', async () => {
    vi.useFakeTimers();
    const watch: { fire?: () => void } = {};
    const pwDump = vi.fn(async () => '[]');
    const monitor = openLinuxMediaPrivacyMonitor({
      pwDump,
      watchPipeWire: (fire) => {
        watch.fire = fire;
        return () => undefined;
      },
      scanV4l2: () => [],
      pollV4l2Ms: 500,
    });
    try {
      await monitor.pollNow();
      pwDump.mockClear();
      watch.fire?.();
      await vi.advanceTimersByTimeAsync(300);
      expect(pwDump).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(750);
      expect(pwDump).toHaveBeenCalledTimes(2);
    } finally {
      monitor.stop();
      vi.useRealTimers();
    }
  });

  it('coalesces rapid PipeWire event bursts without overlapping concurrent pw-dump spawns', async () => {
    let activeCalls = 0;
    let maxConcurrent = 0;
    let totalCalls = 0;
    const watch: { fire?: () => void } = {};
    const monitor = openLinuxMediaPrivacyMonitor({
      pwDump: async () => {
        activeCalls += 1;
        totalCalls += 1;
        maxConcurrent = Math.max(maxConcurrent, activeCalls);
        await new Promise((resolve) => setTimeout(resolve, 25));
        activeCalls -= 1;
        return '[]';
      },
      pwDestroy: async () => undefined,
      watchPipeWire: (onChange) => {
        watch.fire = onChange;
        return () => undefined;
      },
      scanV4l2: () => [],
      pollV4l2Ms: 60_000,
    });
    try {
      for (let i = 0; i < 20; i += 1) watch.fire?.();
      await new Promise((resolve) => setTimeout(resolve, 90));
      expect(maxConcurrent).toBe(1);
      expect(totalCalls).toBeLessThanOrEqual(3);
    } finally {
      monitor.stop();
    }
  });

  it('triggers PipeWire re-poll on changed: blocks lacking type: when stream state transitions to running', () => {
    const filter = createPwMonRelevanceFilter();
    expect(filter('changed:\n')).toBe(false);
    expect(filter('  id: 84\n')).toBe(false);
    expect(filter('  state: "suspended" -> "running"\n')).toBe(true);
  });
});
