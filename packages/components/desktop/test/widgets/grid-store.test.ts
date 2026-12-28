/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Screen } from '@kgx/spaces';
import { createMemoryStore } from '../../src/mocks/system.js';
import { firstNotes, NotesSession, openNotes } from '../../src/programs/notes/index.js';
import {
  createClockWidgetProvider,
  createNotesWidgetProvider,
  DEFAULT_WIDGET_INSTANCES,
  gridSpecForScreen,
  packNotificationCenterRows,
  parseWidgetManifestList,
  placementsOverlap,
  registerBuiltinWidgets,
  resolveMagneticDrop,
  resolveWidgetRenderingMode,
  WIDGET_IPC_TOPICS,
  WidgetManager,
  type WidgetIpcTransport,
  type WidgetProvider,
} from '../../src/widgets/index.js';

const SCREEN_MAIN: Screen = {
  id: 'main',
  frame: { x: 0, y: 0, width: 1440, height: 900 },
  insets: { top: 28, bottom: 78, left: 0, right: 0 },
  scale: 1,
};

const SCREEN_SIDE: Screen = {
  id: 'side',
  frame: { x: 1440, y: 0, width: 1280, height: 800 },
  insets: { top: 28, bottom: 78, left: 0, right: 0 },
  scale: 1,
};

function createFakeIpc(): {
  readonly transport: WidgetIpcTransport;
  readonly emit: (from: string, topic: string, data: unknown) => void;
} {
  const listeners = new Map<
    string,
    Set<(msg: { readonly from: string; readonly topic: string; readonly data: unknown }) => void>
  >();
  return {
    transport: {
      send: async () => true,
      on: (topic, listener) => {
        const set = listeners.get(topic) ?? new Set();
        set.add(listener);
        listeners.set(topic, set);
        return () => set.delete(listener);
      },
    },
    emit: (from, topic, data) => {
      for (const listener of listeners.get(topic) ?? []) {
        listener({ from, topic, data });
      }
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('magnetic widget grid and Notification Center packing', () => {
  it('snaps to the nearest magnetic slot and relocates colliding neighbors without overlap', () => {
    const spec = gridSpecForScreen(SCREEN_MAIN);
    const placed = [
      { instanceId: 'a', family: 'small' as const, col: 0, row: 0 },
      { instanceId: 'b', family: 'small' as const, col: 1, row: 0 },
    ];

    // Drop a medium widget directly onto (0, 0), colliding with both 'a' and 'b'.
    const snap = resolveMagneticDrop({
      spec,
      placed,
      family: 'medium',
      x: spec.originX + 4,
      y: spec.originY + 6,
    });

    expect(snap.col).toBe(0);
    expect(snap.row).toBe(0);
    expect(snap.snappedToEdge).toBe(true);
    expect(snap.relocated.length).toBe(2);

    const dropped = { instanceId: 'new', family: 'medium' as const, col: snap.col, row: snap.row };
    const finalLayout = [dropped, ...snap.relocated];
    for (let i = 0; i < finalLayout.length; i += 1) {
      for (let j = i + 1; j < finalLayout.length; j += 1) {
        expect(placementsOverlap(finalLayout[i]!, finalLayout[j]!)).toBe(false);
      }
    }
  });

  it('packs consecutive Notification Center small widgets side by side and medium/large full width', () => {
    const rows = packNotificationCenterRows([
      { instanceId: 's1', family: 'small' },
      { instanceId: 's2', family: 'small' },
      { instanceId: 'm1', family: 'medium' },
      { instanceId: 's3', family: 'small' },
      { instanceId: 'l1', family: 'large' },
    ]);

    expect(rows).toHaveLength(4);
    expect(rows[0]!.kind).toBe('pair');
    if (rows[0]!.kind === 'pair') {
      expect(rows[0]!.items.map((i) => i.instanceId)).toEqual(['s1', 's2']);
    }
    expect(rows[1]!.kind).toBe('full');
    if (rows[1]!.kind === 'full') {
      expect(rows[1]!.item.instanceId).toBe('m1');
    }
    expect(rows[2]!.kind).toBe('pair');
    if (rows[2]!.kind === 'pair') {
      expect(rows[2]!.items.map((i) => i.instanceId)).toEqual(['s3']);
    }
    expect(rows[3]!.kind).toBe('full');
    if (rows[3]!.kind === 'full') {
      expect(rows[3]!.item.instanceId).toBe('l1');
    }
  });

  it('resolves HIG monochrome vs fullColor visual modes cleanly', () => {
    expect(
      resolveWidgetRenderingMode({
        style: 'automatic',
        surface: 'desktop',
        desktopFocused: true,
        editMode: false,
      }),
    ).toBe('fullColor');

    expect(
      resolveWidgetRenderingMode({
        style: 'automatic',
        surface: 'desktop',
        desktopFocused: false,
        editMode: false,
      }),
    ).toBe('monochrome');

    expect(
      resolveWidgetRenderingMode({
        style: 'automatic',
        surface: 'desktop',
        desktopFocused: false,
        editMode: false,
        prefersFullColor: true,
      }),
    ).toBe('fullColor');

    expect(
      resolveWidgetRenderingMode({
        style: 'monochrome',
        surface: 'desktop',
        desktopFocused: true,
        editMode: false,
        prefersFullColor: true,
      }),
    ).toBe('monochrome');

    expect(
      resolveWidgetRenderingMode({
        style: 'monochrome',
        surface: 'notificationCenter',
        desktopFocused: false,
        editMode: false,
      }),
    ).toBe('fullColor');
  });
});

describe('WidgetManager persistence, per-instance configs, timelines, and intents', () => {
  it('persists multi-screen placements and independent per-instance Clock timezones', () => {
    const store = createMemoryStore();
    const manager = new WidgetManager({ store });
    manager.register(createClockWidgetProvider());

    const ny = manager.addWidget({
      widgetId: 'com.kazumigx.yuzuos.clock.world',
      family: 'small',
      surface: 'desktop',
      screen: SCREEN_MAIN,
      config: { timezone: 'America/New_York', showSeconds: true, showDigital: true },
    });
    const tokyo = manager.addWidget({
      widgetId: 'com.kazumigx.yuzuos.clock.world',
      family: 'medium',
      surface: 'desktop',
      screen: SCREEN_SIDE,
      config: { timezone: 'Asia/Tokyo', showSeconds: false, showDigital: true },
    });

    expect(ny).not.toBeNull();
    expect(tokyo).not.toBeNull();
    manager.updateConfig(tokyo!.instanceId, { timezone: 'Europe/London' });
    manager.dispose();

    // Rehydrate from StorePort into a fresh WidgetManager session.
    const restored = new WidgetManager({ store });
    restored.register(createClockWidgetProvider());
    const configs = restored.getCurrentConfigurations();
    const nyRestored = configs.find((c) => c.instanceId === ny!.instanceId);
    const londonRestored = configs.find((c) => c.instanceId === tokyo!.instanceId);

    expect(nyRestored?.surface).toBe('desktop');
    expect(nyRestored?.screenId).toBe('main');
    expect(nyRestored?.config.timezone).toBe('America/New_York');
    expect(londonRestored?.surface).toBe('desktop');
    expect(londonRestored?.screenId).toBe('side');
    expect(londonRestored?.config.timezone).toBe('Europe/London');
    restored.dispose();
  });

  it('moves widgets between Desktop and Notification Center and reorders the stack', () => {
    const manager = new WidgetManager({ initial: DEFAULT_WIDGET_INSTANCES });
    registerBuiltinWidgets(manager);

    const ncBefore = manager
      .state()
      .instances.filter((i) => i.surface === 'notificationCenter')
      .sort((a, b) => a.order - b.order);
    expect(ncBefore.map((i) => i.instanceId)).toEqual([
      'starter-nc-calendar',
      'starter-nc-clock',
      'starter-nc-weather',
    ]);

    manager.reorderNotificationCenter('starter-nc-weather', 0);
    const ncReordered = manager
      .state()
      .instances.filter((i) => i.surface === 'notificationCenter')
      .sort((a, b) => a.order - b.order);
    expect(ncReordered[0]!.instanceId).toBe('starter-nc-weather');

    // Drag-out from Notification Center to Desktop
    manager.moveToDesktop({
      instanceId: 'starter-nc-weather',
      screen: SCREEN_MAIN,
      x: 420,
      y: 260,
    });
    const moved = manager.state().instances.find((i) => i.instanceId === 'starter-nc-weather');
    expect(moved?.surface).toBe('desktop');

    // Move back to Notification Center at index 1
    manager.moveToNotificationCenter('starter-nc-weather', 1);
    const movedBack = manager.state().instances.find((i) => i.instanceId === 'starter-nc-weather');
    expect(movedBack?.surface).toBe('notificationCenter');
    manager.dispose();
  });

  it('schedules timeline entries, reacts to IPC reloads/snapshots, and pauses under throttling', async () => {
    const ipc = createFakeIpc();
    let now = 1_000_000;
    let fetches = 0;

    const provider: WidgetProvider<{ readonly step: number }> = {
      manifest: {
        id: 'com.test.timeline',
        appId: 'test.app',
        appName: 'Test App',
        displayName: 'Timeline Counter',
        description: 'Advances on schedule',
        supportedFamilies: ['small'],
        refreshPolicy: { intervalSeconds: 10, pushEnabled: true, throttleWhenHidden: true },
      },
      placeholder: () => ({ step: 0 }),
      getTimeline: ({ now: t }) => {
        fetches += 1;
        return {
          entries: [
            { date: t, data: { step: fetches * 10 } },
            { date: t + 2_000, data: { step: fetches * 10 + 1 } },
          ],
          policy: 'atEnd',
        };
      },
      render: () => null,
    };

    const manager = new WidgetManager({ ipc: ipc.transport, now: () => now });
    manager.register(provider);
    const inst = manager.addWidget({
      widgetId: 'com.test.timeline',
      family: 'small',
      surface: 'desktop',
      screen: SCREEN_MAIN,
    })!;
    await Promise.resolve();
    const stepOf = (): number | undefined =>
      (manager.state().runtime[inst.instanceId]?.data as { readonly step?: number } | undefined)
        ?.step;
    expect(stepOf()).toBe(10);

    // Advance into the second scheduled timeline entry without refetching.
    now += 2_000;
    await vi.advanceTimersByTimeAsync(2_000);
    expect(fetches).toBe(1);
    expect(stepOf()).toBe(11);

    // Pause under low-power throttling; advancing past intervalSeconds must NOT refetch.
    manager.setThrottled('lowPower', true);
    now += 15_000;
    await vi.advanceTimersByTimeAsync(15_000);
    expect(fetches).toBe(1);

    // Releasing throttle immediately refreshes timelines.
    manager.setThrottled('lowPower', false);
    await Promise.resolve();
    expect(fetches).toBe(2);

    // IPC reloadTimelines triggers an immediate reload.
    ipc.emit('test.app', WIDGET_IPC_TOPICS.reloadTimelines, { widgetId: 'com.test.timeline' });
    await Promise.resolve();
    expect(fetches).toBe(3);

    // Malicious or mismatched app cannot trigger reload or spoof snapshot for another app's widget.
    ipc.emit('other.app', WIDGET_IPC_TOPICS.reloadTimelines, { widgetId: 'com.test.timeline' });
    await Promise.resolve();
    expect(fetches).toBe(3);

    // IPC pushSnapshot updates the live runtime entry directly.
    ipc.emit('other.app', WIDGET_IPC_TOPICS.pushSnapshot, {
      widgetId: 'com.test.timeline',
      instanceId: inst.instanceId,
      data: { step: 666 },
    });
    expect(stepOf()).not.toBe(666);

    ipc.emit('test.app', WIDGET_IPC_TOPICS.pushSnapshot, {
      widgetId: 'com.test.timeline',
      instanceId: inst.instanceId,
      data: { step: 999 },
    });
    expect(stepOf()).toBe(999);

    // Unregistering with purgeInstances removes both catalog entry and placed instances & persists.
    manager.unregisterApp('test.app', { purgeInstances: true });
    expect(manager.providerOf('com.test.timeline')).toBeUndefined();
    expect(manager.state().manifests).toEqual([]);
    expect(manager.state().instances).toEqual([]);
    expect(manager.state().runtime[inst.instanceId]).toBeUndefined();
    manager.dispose();
  });

  it('executes Notes toggle-task Action Intent in background and guards stalling intents', async () => {
    const notesSession = new NotesSession(openNotes(createMemoryStore(), firstNotes), {
      open: async () => [],
      save: async () => undefined,
      copy: () => undefined,
      openLink: () => undefined,
    });
    const manager = new WidgetManager();
    manager.register(createNotesWidgetProvider(notesSession));

    const inst = manager.addWidget({
      widgetId: 'com.kazumigx.yuzuos.notes.checklist',
      family: 'medium',
      surface: 'desktop',
      screen: SCREEN_MAIN,
    })!;
    await Promise.resolve();

    const firstTaskNote = notesSession.store
      .state()
      .notes.find((n) => n.blocks.some((b) => b.type === 'text' && b.kind === 'check'));
    const checkBlock = firstTaskNote?.blocks.find((b) => b.type === 'text' && b.kind === 'check');
    expect(firstTaskNote).toBeDefined();
    expect(checkBlock).toBeDefined();
    const initialChecked = checkBlock!.type === 'text' ? checkBlock!.checked : false;

    const result = await manager.runIntent(inst.instanceId, 'toggle-task', {
      noteId: firstTaskNote!.id,
      blockId: checkBlock!.id,
    });
    expect(result.ok).toBe(true);

    const updatedBlock = notesSession.store
      .state()
      .notes.find((n) => n.id === firstTaskNote!.id)
      ?.blocks.find((b) => b.id === checkBlock!.id);
    expect(updatedBlock?.type === 'text' && updatedBlock.checked).toBe(!initialChecked);

    // Verify timeout guard on a hanging external intent.
    manager.register({
      manifest: {
        id: 'com.test.slow',
        appId: 'slow.app',
        appName: 'Slow',
        displayName: 'Slow Widget',
        description: 'Hangs on intent',
        supportedFamilies: ['small'],
        refreshPolicy: { intervalSeconds: 0 },
      },
      placeholder: () => ({}),
      getTimeline: ({ now }) => ({ entries: [{ date: now, data: {} }], policy: 'never' }),
      performIntent: () => new Promise(() => undefined),
      render: () => null,
    });
    const slow = manager.addWidget({
      widgetId: 'com.test.slow',
      family: 'small',
      surface: 'desktop',
      screen: SCREEN_MAIN,
    })!;
    const pending = manager.runIntent(slow.instanceId, 'hang');
    await vi.advanceTimersByTimeAsync(8_500);
    const timedOut = await pending;
    expect(timedOut.ok).toBe(false);
    expect(timedOut.message).toMatch(/timed out/i);
    manager.dispose();
  });

  it('validates untrusted widgets.json manifests with parseWidgetManifestList', () => {
    const parsed = parseWidgetManifestList({
      widgets: [
        {
          id: 'org.example.music.now',
          appId: 'org.example.music',
          appName: 'Music',
          displayName: 'Now Playing',
          description: 'Shows current track',
          supportedFamilies: ['small', 'medium', 'bogus'],
          refreshPolicy: { intervalSeconds: 60, pushEnabled: true },
          configurationSchema: {
            fields: [
              {
                key: 'playlist',
                label: 'Playlist',
                type: 'dynamicOptions',
                defaultValue: 'favorites',
                queryKey: 'playlists',
              },
              { key: 'showArt', label: 'Show Artwork', type: 'boolean', defaultValue: true },
            ],
          },
          intents: [{ id: 'play-pause', title: 'Play / Pause' }],
        },
        { id: '', appId: 'broken', displayName: 'Missing ID', supportedFamilies: ['small'] },
        { id: 'no.families', appId: 'broken', displayName: 'No Families', supportedFamilies: [] },
      ],
    });

    expect(parsed).toHaveLength(1);
    expect(parsed[0]!.id).toBe('org.example.music.now');
    expect(parsed[0]!.supportedFamilies).toEqual(['small', 'medium']);
    expect(parsed[0]!.configurationSchema?.fields).toHaveLength(2);
    expect(parsed[0]!.intents?.[0]?.id).toBe('play-pause');
  });
});
