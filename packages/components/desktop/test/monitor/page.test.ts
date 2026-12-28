/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import { BrowserMonitor, type RunningApp } from '../../src/programs/monitor/page/backend.js';
import { Browser, heapOf, powerOf } from '../../src/programs/monitor/page/browser.js';
import { ENGINE, PAGE, PageMeter, type Call } from '../../src/programs/monitor/page/meter.js';
import { Deriver } from '../../src/programs/monitor/model/derive.js';

const spin = (ms: number): void => {
  const end = performance.now() + ms;
  while (performance.now() < end);
};

/** A page of its own, so that the one of the test stays as it is. */
function page() {
  const frames: ((at: number) => void)[] = [];
  class Port {
    heard: unknown;
    get onmessage(): unknown {
      return this.heard;
    }
    set onmessage(value: unknown) {
      this.heard = value;
    }
  }
  class Target {
    readonly heard = new Set<unknown>();
    addEventListener(_type: string, listener: unknown): void {
      this.heard.add(listener);
    }
    removeEventListener(_type: string, listener: unknown): void {
      this.heard.delete(listener);
    }
  }
  const ended: string[] = [];
  class Worker {
    constructor(readonly url: string) {}
    terminate(): void {
      ended.push(this.url);
    }
  }
  class Storage {
    getItem(): string {
      return 'four';
    }
    setItem(_key: string, _value: string): void {}
  }
  const scope = {
    requestAnimationFrame: (callback: (at: number) => void) => frames.push(callback),
    setTimeout: (callback: () => void) => callback(),
    EventTarget: Target,
    MessagePort: Port,
    Storage,
    Worker,
  };
  const meter = new PageMeter();
  meter.install(scope);
  return { scope, meter, frames, ended };
}

describe('the meter of a page', () => {
  it('counts the time of what the browser calls, and tells the engine from the page', () => {
    const { scope, meter, frames } = page();
    const engine = Object.assign(() => spin(4), { _wbg_cb_unref: () => undefined });
    scope.requestAnimationFrame(engine);
    scope.requestAnimationFrame(() => spin(2));
    for (const frame of frames) frame(0);
    expect(meter.work.get(ENGINE)?.ms).toBeGreaterThanOrEqual(4);
    expect(meter.work.get(PAGE)?.ms).toBeGreaterThanOrEqual(2);
    expect(meter.work.get(ENGINE)?.calls).toBe(1);
  });

  it('counts a call within another once, and what a program claims is not counted again', () => {
    const { scope, meter } = page();
    const calls: Call[] = [];
    meter.hear((call) => calls.push(call));
    const from = performance.now();
    scope.setTimeout(() => {
      scope.setTimeout(() => spin(3));
      meter.claim('notes', 2);
    });
    expect(calls).toHaveLength(1);
    expect(meter.work.get('notes')).toEqual({ ms: 2, calls: 1 });
    expect(meter.work.get(PAGE)?.ms).toBeLessThanOrEqual(performance.now() - from - 2);
  });

  it('counts also what fails, and lets the fault through', () => {
    const { scope, meter } = page();
    const fail = (): void =>
      scope.setTimeout(() => {
        throw new Error('no');
      });
    expect(fail).toThrow('no');
    expect(meter.work.get(PAGE)?.calls).toBe(1);
    scope.setTimeout(() => undefined);
    expect(meter.work.get(PAGE)?.calls).toBe(2);
  });

  it('leaves listeners as they are for the page: each is there once and goes away', () => {
    const { scope, meter } = page();
    const target = new scope.EventTarget();
    const listener = vi.fn();
    target.addEventListener('press', listener);
    target.addEventListener('press', listener);
    expect(target.heard.size).toBe(1);
    const [heard] = target.heard;
    if (typeof heard === 'function') heard('event');
    expect(listener).toHaveBeenCalledWith('event');
    expect(meter.work.get(PAGE)?.calls).toBe(1);
    target.removeEventListener('press', listener);
    expect(target.heard.size).toBe(0);
  });

  it('gives a port the listener back that it got', () => {
    const { scope } = page();
    const port = new scope.MessagePort();
    const listener = (): void => undefined;
    port.onmessage = listener;
    expect(port.onmessage).toBe(listener);
    expect(port.heard).not.toBe(listener);
  });

  it('knows the threads as long as they live, and what is kept', () => {
    const { scope, meter, ended } = page();
    const worker = new scope.Worker('/sky.js');
    expect([...meter.workers.values()]).toMatchObject([{ url: '/sky.js' }]);
    worker.terminate();
    expect(meter.workers.size).toBe(0);
    expect(ended).toEqual(['/sky.js']);
    const storage = new scope.Storage();
    storage.getItem();
    storage.setItem('a', 'abc');
    expect(meter.kept).toEqual({ readBytes: 8, writtenBytes: 6, reads: 1, writes: 1 });
  });
});

describe('what a browser tells', () => {
  it('reads the battery, and says nothing where there is none', () => {
    expect(powerOf(undefined)).toMatchObject({ source: null, charge: null });
    expect(powerOf({ level: 0.5, charging: false, dischargingTime: 3600 })).toMatchObject({
      source: 'battery',
      charge: 50,
      minutes: 60,
    });
    expect(powerOf({ level: 1, charging: true, chargingTime: 0 })).toMatchObject({
      source: 'ac',
      charging: false,
      minutes: null,
    });
    expect(powerOf({ level: 0.2, charging: false, dischargingTime: Infinity }).minutes).toBeNull();
  });

  it('reads the memory by the threads that have it', () => {
    const measured = {
      bytes: 30,
      breakdown: [
        { bytes: 20, attribution: [{ url: '/', scope: 'Window' }] },
        { bytes: 10, attribution: [{ url: '/sky.js', scope: 'DedicatedWorkerGlobalScope' }] },
        { bytes: 0, attribution: [] },
      ],
    };
    expect(heapOf(measured, 100)).toEqual({
      used: 30,
      limit: 100,
      parts: [
        { bytes: 20, urls: [] },
        { bytes: 10, urls: ['/sky.js'] },
      ],
    });
    expect(heapOf('nothing', null)).toBeNull();
  });
});

describe('the monitor of a page', () => {
  const monitorOf = (running: RunningApp[]) => {
    const { scope, meter, ended } = page();
    let now = meter.started;
    const quit = vi.fn();
    const monitor = new BrowserMonitor({
      apps: () => running,
      quit,
      user: () => 'yuzu',
      meter,
      browser: new Browser({}),
      now: () => now,
    });
    return {
      scope,
      meter,
      ended,
      monitor,
      quit,
      read: (ms = 1000) => {
        now += ms;
        return monitor.read();
      },
    };
  };

  it('has only what is there, with what was measured of it', () => {
    const { scope, meter, read } = monitorOf([{ id: 'notes', name: 'Notes', windows: 1 }]);
    new scope.Worker('/a/sky.js?v=1');
    const deriver = new Deriver();
    deriver.next(read());
    meter.claim('notes', 250);
    const { rows, moment } = deriver.next(read());
    expect(rows.map(({ name }) => name)).toEqual(['YuzuOS', 'Notes', 'sky.js']);
    expect(rows[1]).toMatchObject({ cpu: 25, app: 'notes', user: 'yuzu' });
    expect(moment.user).toBeCloseTo(0.25);
    // Of a thread the browser tells no time, and nobody makes one up.
    expect(rows[2]).toMatchObject({ cpu: null, energy: null });
  });

  it('ends programs and threads, but not the page itself', async () => {
    const { scope, monitor, quit, ended, read } = monitorOf([
      { id: 'notes', name: 'Notes', windows: 1 },
    ]);
    new scope.Worker('/sky.js');
    const pidOf = (name: string): number =>
      read().processes.find((one) => one.name === name)?.pid ?? -1;
    expect(await monitor.end(pidOf('Notes'))).toBe('done');
    expect(quit).toHaveBeenCalledWith('notes');
    expect(await monitor.end(pidOf('sky.js'))).toBe('done');
    expect(ended).toEqual(['/sky.js']);
    expect(await monitor.end(pidOf('YuzuOS'))).toBe('denied');
    expect(await monitor.end(99_999)).toBe('gone');
  });

  it('says that nothing is known where nothing is measured', () => {
    const monitor = new BrowserMonitor({
      apps: () => [{ id: 'notes', name: 'Notes', windows: 1 }],
      quit: vi.fn(),
      user: () => 'yuzu',
      meter: new PageMeter(),
      browser: new Browser({}),
    });
    const { cores, processes } = monitor.read();
    expect(cores).toEqual([]);
    expect(processes.every(({ cpuMs }) => cpuMs === null)).toBe(true);
  });
});
