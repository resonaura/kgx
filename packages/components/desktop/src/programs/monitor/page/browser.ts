/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PageStat, PowerStat } from '../model/types.js';

/* What a browser may tell, and not each one does: all of it is looked for, and checked. */

const isObject = (value: unknown): value is object => typeof value === 'object' && value !== null;
const method = (of: unknown, name: string): ((...args: unknown[]) => unknown) | undefined => {
  if (!isObject(of)) return undefined;
  const found: unknown = Reflect.get(of, name);
  return typeof found === 'function' ? (...args) => Reflect.apply(found, of, args) : undefined;
};
const numberOf = (of: unknown, name: string): number | null => {
  const value: unknown = isObject(of) ? Reflect.get(of, name) : undefined;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

const NO_POWER: PowerStat = {
  source: null,
  charge: null,
  charging: false,
  minutes: null,
  watts: null,
};

export function powerOf(battery: unknown): PowerStat {
  const level = numberOf(battery, 'level');
  if (level === null || !isObject(battery)) return NO_POWER;
  const charging = Reflect.get(battery, 'charging') === true;
  const seconds = numberOf(battery, charging ? 'chargingTime' : 'dischargingTime');
  return {
    source: charging ? 'ac' : 'battery',
    charge: level * 100,
    charging: charging && level < 1,
    minutes: seconds === null || seconds === 0 ? null : seconds / 60,
    watts: null,
  };
}

export interface HeapPart {
  readonly bytes: number;
  /** The threads that have it, by the address of their script. */
  readonly urls: readonly string[];
}

export interface Heap {
  readonly used: number;
  readonly limit: number | null;
  readonly parts: readonly HeapPart[];
}

/** What `measureUserAgentSpecificMemory` gives. */
export function heapOf(measured: unknown, limit: number | null): Heap | null {
  const used = numberOf(measured, 'bytes');
  if (used === null || !isObject(measured)) return null;
  const breakdown: unknown = Reflect.get(measured, 'breakdown');
  const parts = (Array.isArray(breakdown) ? breakdown : []).flatMap((part: unknown): HeapPart[] => {
    const bytes = numberOf(part, 'bytes');
    const of: unknown = isObject(part) ? Reflect.get(part, 'attribution') : undefined;
    if (bytes === null || bytes === 0 || !Array.isArray(of)) return [];
    const urls = of.flatMap((one: unknown) => {
      const [url, scope] = isObject(one)
        ? [Reflect.get(one, 'url'), Reflect.get(one, 'scope')]
        : [undefined, undefined];
      return typeof url === 'string' && scope !== 'Window' ? [url] : [];
    });
    return [{ bytes, urls }];
  });
  return { used, limit, parts };
}

const LOADS = ['nominal', 'fair', 'serious', 'critical'] as const;
/** The exact measure waits for the browser to clean up, so it is not asked for all the time. */
const HEAP_MS = 10_000;

/** Follows what comes by itself: the battery, the load of the computer, and the memory. */
export class Browser {
  power: PowerStat = NO_POWER;
  load: PageStat['load'] = null;
  private exact: Heap | null = null;
  private asked = -Infinity;
  private asking = false;
  private battery: unknown;
  private stopLoad: (() => void) | undefined;

  constructor(private readonly scope: object = globalThis) {}

  start(): void {
    const battery = method(Reflect.get(this.scope, 'navigator'), 'getBattery');
    if (battery && this.battery === undefined)
      Promise.resolve(battery()).then(
        (found) => (this.battery = found),
        // It is closed to this page.
        () => (this.battery = null),
      );
    const Observer: unknown = Reflect.get(this.scope, 'PressureObserver');
    if (typeof Observer !== 'function' || this.stopLoad) return;
    const observer: unknown = Reflect.construct(Observer, [
      (records: unknown) => {
        const last: unknown = Array.isArray(records) ? records.at(-1) : undefined;
        const state: unknown = isObject(last) ? Reflect.get(last, 'state') : undefined;
        this.load = LOADS.find((one) => one === state) ?? null;
      },
    ]);
    this.stopLoad = () => method(observer, 'disconnect')?.();
    Promise.resolve(method(observer, 'observe')?.('cpu', { sampleInterval: 1000 })).catch(() => {
      this.load = null;
    });
  }

  stop(): void {
    this.stopLoad?.();
    this.stopLoad = undefined;
  }

  read(at: number): void {
    this.power = powerOf(this.battery);
    const { performance } = globalThis;
    const measure = method(performance, 'measureUserAgentSpecificMemory');
    if (!measure || this.asking || at - this.asked < HEAP_MS) return;
    this.asking = true;
    this.asked = at;
    const measured = async (): Promise<unknown> => measure();
    measured()
      .then(
        (found) => (this.exact = heapOf(found, this.limit())),
        // Only a page that is alone in its process is told; the short measure is left then.
        () => (this.asked = Infinity),
      )
      .finally(() => (this.asking = false));
  }

  private limit(): number | null {
    return numberOf(Reflect.get(performance, 'memory'), 'jsHeapSizeLimit');
  }

  heap(): Heap | null {
    if (this.exact) return this.exact;
    const used = numberOf(Reflect.get(performance, 'memory'), 'usedJSHeapSize');
    return used === null ? null : { used, limit: this.limit(), parts: [] };
  }
}
