/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

// @vitest-environment happy-dom

import * as React from 'react';
import { act, Profiler } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { focusWindow } from '@kgx/spaces';
import { getGlobalWallpaperManager } from '@kgx/ui';
import { Desktop, type DesktopShell } from '../src/index.js';
import { createMemoryStore, createMockSystem, MockDesktop } from '../src/mocks/index.js';
import { openClock } from '../src/programs/clock/index.js';
import { useLiveWindow } from '../src/view/context.js';
import { screen } from './fixtures/screen.js';

const FRAME = { x: 0, y: 0, width: 1280, height: 800 };

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('DOM desktop StrictMode and re-render isolation', () => {
  it('restores each saved app window once under React.StrictMode', () => {
    const store = createMemoryStore();
    let firstShell: DesktopShell | null = null;
    const first = screen(
      <MockDesktop
        store={store}
        startMs={0}
        screens={[{ id: 'main', frame: FRAME, scale: 1 }]}
        onReady={(made) => {
          firstShell = made;
        }}
      />,
    );
    act(() => {
      firstShell!.open('files');
      firstShell!.open('calculator');
      firstShell!.open('settings');
      vi.advanceTimersByTime(50);
    });
    act(() => void window.dispatchEvent(new Event('pagehide')));
    first.close();

    let shell: DesktopShell | null = null;
    const page = screen(
      <React.StrictMode>
        <MockDesktop
          store={store}
          startMs={0}
          screens={[{ id: 'main', frame: FRAME, scale: 1 }]}
          onReady={(made) => {
            shell = made;
          }}
        />
      </React.StrictMode>,
    );
    act(() => void vi.advanceTimersByTime(50));

    expect(shell).not.toBeNull();
    const windows = Object.values(shell!.state().desktop.windows);
    expect(windows.map(({ app }) => app)).toEqual(['files', 'calculator', 'settings']);
    expect(page.all('[data-kgx-kind="desktop-window"]')).toHaveLength(3);
    page.close();
  });

  it('isolates open app windows from menu bar, spotlight, clock, notifications, drags, and parent re-renders', () => {
    const commits = new Map<string, number>();
    const bump = (app: string): void => {
      commits.set(app, (commits.get(app) ?? 0) + 1);
    };
    const StubApp = React.memo(function StubApp({ app }: { readonly app: string }) {
      return (
        <Profiler id={`app:${app}`} onRender={() => bump(app)}>
          <div data-stub-app={app}>{app}</div>
        </Profiler>
      );
    });

    const system = createMockSystem({
      startMs: 0,
      content: (_id, app) => <StubApp app={app} />,
    });

    let shell: DesktopShell | null = null;
    const renderDesktop = (tag: number) => (
      <React.StrictMode>
        <Desktop
          ports={system.ports}
          screens={[{ id: 'main', frame: { ...FRAME }, scale: 1 }]}
          onShell={(next) => {
            shell = next;
            void tag;
          }}
        />
      </React.StrictMode>
    );

    const page = screen(renderDesktop(0));
    expect(shell).not.toBeNull();

    act(() => {
      shell!.open('photos');
      shell!.open('settings');
      shell!.open('calculator');
      // The shell draws the title of this one; the others bring their own.
      system.compositor.open({ appId: 'plain', title: 'Plain', width: 500, height: 400 });
      vi.advanceTimersByTime(50);
    });
    expect(page.all('[data-kgx-kind="desktop-window"]')).toHaveLength(4);
    expect([...commits.keys()].sort()).toEqual(['calculator', 'photos', 'plain', 'settings']);
    commits.clear();

    // 1. Minute tick in the menu bar clock must not re-render open apps.
    act(() => void vi.advanceTimersByTime(65_000));
    expect(commits.size).toBe(0);

    // 2. Opening & closing Menu Bar + Spotlight must not re-render open apps.
    act(() => shell!.set({ bar: { screen: 'main', id: 'system' } }));
    act(() => shell!.set({ bar: null }));
    act(() => shell!.command('search'));
    act(() => shell!.set({ view: 'desk' }));
    expect(commits.size).toBe(0);

    // 3. Notifications arriving & dismissing must not re-render open apps.
    act(() => {
      system.notify({ appId: 'photos', title: 'Ping', body: 'Hello' });
      vi.advanceTimersByTime(100);
    });
    expect(commits.size).toBe(0);

    // 4. Parent re-render with newly allocated screens array & inline onShell must not re-render apps.
    page.render(renderDesktop(1));
    page.render(renderDesktop(2));
    expect(commits.size).toBe(0);

    // 5. Dragging one window must not re-render other open apps.
    const photosWin = Object.values(shell!.state().desktop.windows).find(
      (w) => w.app === 'photos',
    )!;
    const settingsWin = Object.values(shell!.state().desktop.windows).find(
      (w) => w.app === 'settings',
    )!;
    const title = page.all(
      '[data-kgx-kind="desktop-window"][data-app="plain"] [data-kgx-kind="window-title"]',
    )[0];
    if (!title) throw new Error('missing the title of the window');
    page.pointer(title, 'pointerdown', 400, 120);
    for (let i = 1; i <= 8; i += 1) {
      page.pointer(title, 'pointermove', 400 + i * 5, 120 + i * 4);
    }
    page.pointer(title, 'pointerup', 440, 152);
    expect(commits.get('settings') ?? 0).toBe(0);
    expect(commits.get('photos') ?? 0).toBe(0);
    expect(commits.get('calculator') ?? 0).toBe(0);

    // 6. Focus switch between photos and settings must not re-render untouched calculator.
    commits.clear();
    act(() => shell!.act((state) => focusWindow(state, photosWin.id)));
    act(() => shell!.act((state) => focusWindow(state, settingsWin.id)));
    expect(commits.get('calculator') ?? 0).toBe(0);

    page.close();
  });

  it('isolates live window subscriptions, wallpaper invalidations, level OSD, and idle ClockSession', () => {
    const liveReads = new Map<string, number>();
    function LiveProbe({ id, app }: { readonly id: number; readonly app: string }) {
      const width = useLiveWindow(id, (w) => {
        liveReads.set(app, (liveReads.get(app) ?? 0) + 1);
        return w?.rect.width ?? 0;
      });
      return <div data-probe={app}>{width}</div>;
    }

    const system = createMockSystem({
      startMs: 0,
      content: (id, app) => <LiveProbe id={id} app={app} />,
    });
    let shell: DesktopShell | null = null;
    const page = screen(
      <Desktop
        ports={system.ports}
        screens={[{ id: 'main', frame: { ...FRAME }, scale: 1 }]}
        onShell={(next) => {
          shell = next;
        }}
      />,
    );
    act(() => {
      shell!.open('photos');
      shell!.open('settings');
      shell!.open('calculator');
      vi.advanceTimersByTime(50);
    });

    // 1. Idle desktop mounts zero LevelDisplay OSD status nodes until volume/brightness changes.
    expect(page.all('[role="status"]')).toHaveLength(0);
    act(() => shell!.stepLevel('volume', 6));
    expect(page.all('[role="status"]')).toHaveLength(1);
    act(() => void vi.advanceTimersByTime(1_500));
    act(() => void vi.advanceTimersByTime(350));
    expect(page.all('[role="status"]')).toHaveLength(0);

    // 2. Unrelated wish updates (quiet, dock) must trigger zero WallpaperManager invalidations.
    let wallpaperNotifies = 0;
    const unsubWp = getGlobalWallpaperManager().subscribe(() => {
      wallpaperNotifies += 1;
    });
    act(() => shell!.wish({ quiet: true }));
    act(() => shell!.wish({ dock: { ...shell!.state().wishes.dock, magnification: 1.4 } }));
    unsubWp();
    expect(wallpaperNotifies).toBe(0);

    // 3. Dragging one window must not even invoke useLiveWindow readers on untouched windows.
    const photosWin = Object.values(shell!.state().desktop.windows).find(
      (w) => w.app === 'photos',
    )!;
    liveReads.clear();
    const from = { x: 400, y: 120 };
    act(() =>
      shell!.drag(photosWin.id, { phase: 'start', from, to: from, alt: false, free: false }),
    );
    for (let i = 1; i <= 15; i += 1) {
      act(() =>
        shell!.drag(photosWin.id, {
          phase: 'move',
          from,
          to: { x: 400 + i * 4, y: 120 + i * 2 },
          alt: false,
          free: false,
        }),
      );
    }
    act(() =>
      shell!.drag(photosWin.id, {
        phase: 'end',
        from,
        to: { x: 460, y: 150 },
        alt: false,
        free: false,
      }),
    );
    expect(liveReads.get('settings') ?? 0).toBe(0);
    expect(liveReads.get('calculator') ?? 0).toBe(0);

    // 4. Idle ClockSession schedules zero timers when no alarms are enabled and no timers run.
    const clock = openClock(createMemoryStore());
    const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    const setIntervalSpy = vi.spyOn(globalThis, 'setInterval');
    try {
      const stopClock = clock.start();
      expect(setTimeoutSpy).not.toHaveBeenCalled();
      expect(setIntervalSpy).not.toHaveBeenCalled();
      clock.startTimer(5_000, 'Tea');
      expect(setTimeoutSpy).toHaveBeenCalledTimes(1);
      stopClock();
    } finally {
      setTimeoutSpy.mockRestore();
      setIntervalSpy.mockRestore();
      clock.dispose();
    }

    page.close();
  });
});
