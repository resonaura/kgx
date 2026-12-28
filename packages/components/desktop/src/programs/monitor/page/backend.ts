/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  EndResult,
  OpenThings,
  ProcessStat,
  Reading,
  SystemMonitorBackend,
  Traffic,
} from '../model/types.js';
import { Browser, type Heap } from './browser.js';
import { ENGINE, PAGE, pageMeter, type Call, type PageMeter } from './meter.js';

/** A program of the desktop that runs. */
export interface RunningApp {
  readonly id: string;
  readonly name: string;
  readonly windows: number;
}

export interface BrowserMonitorOptions {
  /** The programs that run now. They end when they are ended. */
  readonly apps: () => readonly RunningApp[];
  readonly quit: (id: string) => void;
  /** Who the page belongs to. */
  readonly user: () => string;
  readonly meter?: PageMeter;
  readonly browser?: Browser;
  readonly now?: () => number;
}

/** The desktop is the first, and the engine that draws it the second. */
const PAGE_PID = 1;
const ENGINE_PID = 2;
/** Threads keep to their own numbers, away from those of the programs. */
const WORKERS = 1000;

const UNKNOWN = {
  path: null,
  responding: true,
  windowed: false,
  keepsAwake: false,
  throttled: false,
  threads: null,
  nice: null,
  cpuMs: null,
  gpuMs: null,
  wakeups: null,
  switches: null,
  minorFaults: null,
  majorFaults: null,
  memory: null,
  resident: null,
  virtual: null,
  shared: null,
  swap: null,
  descriptors: null,
  readBytes: null,
  writtenBytes: null,
  readOps: null,
  writeOps: null,
  sentBytes: null,
  receivedBytes: null,
  sentPackets: null,
  receivedPackets: null,
} as const;

/** The last part of an address, without what a build puts behind it. */
const fileOf = (url: string): string => {
  const path = url.split(/[?#]/, 1)[0] ?? '';
  return path.slice(path.lastIndexOf('/') + 1) || url;
};

const isResource = (entry: PerformanceEntry): entry is PerformanceResourceTiming =>
  'transferSize' in entry;

/** Adds up what came over the network, also after the list of the browser is full. */
class Loads {
  bytes = 0;
  count = 0;
  readonly urls = new Set<string>();

  constructor() {
    if (typeof PerformanceObserver !== 'function') return;
    const known: readonly string[] = PerformanceObserver.supportedEntryTypes ?? [];
    for (const type of ['navigation', 'resource'].filter((one) => known.includes(one)))
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (isResource(entry)) this.add(entry);
      }).observe({ type, buffered: true });
  }

  private add(entry: PerformanceResourceTiming): void {
    this.urls.add(entry.name);
    // Nothing came over the network for one out of the cache.
    if (entry.transferSize === 0) return;
    this.bytes += entry.transferSize;
    this.count += 1;
  }
}

/**
 * The monitor of a page. All it tells is measured in the page itself: the time that its parts take
 * on the main thread, the memory of its scripts, what it loads and what it keeps. Of the rest of the
 * computer a browser tells no page, and what is not known stays empty.
 */
export class BrowserMonitor implements SystemMonitorBackend {
  private readonly meter: PageMeter;
  private readonly browser: Browser;
  private readonly now: () => number;
  private readonly loads = new Loads();
  private readonly pids = new Map<string, { readonly pid: number; readonly started: number }>();
  private nextPid = 10;
  private watching = 0;

  constructor(private readonly options: BrowserMonitorOptions) {
    this.meter = options.meter ?? pageMeter;
    this.browser = options.browser ?? new Browser();
    this.now = options.now ?? Date.now;
  }

  readonly watch = (everyMs: number, listener: (reading: Reading) => void): (() => void) => {
    if (this.watching === 0) this.browser.start();
    this.watching += 1;
    const tell = (): void => listener(this.read());
    const first = setTimeout(tell, 0);
    const timer = setInterval(tell, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      this.watching -= 1;
      if (this.watching === 0) this.browser.stop();
    };
  };

  read(): Reading {
    const at = this.now();
    this.browser.read(at);
    const { meter } = this;
    const { memories, kept, started } = meter;
    const heap = this.browser.heap();
    const assembly = [...memories].reduce((sum, { buffer }) => sum + buffer.byteLength, 0);
    const busy = [...meter.work.values()].reduce((sum, { ms }) => sum + ms, 0);
    const network: Traffic = {
      inBytes: this.loads.bytes,
      inCount: this.loads.count,
      outBytes: null,
      outCount: this.loads.count,
    };
    const disk: Traffic = {
      inBytes: kept.readBytes,
      outBytes: kept.writtenBytes,
      inCount: kept.reads,
      outCount: kept.writes,
    };
    return {
      at,
      cores: meter.on ? [{ user: busy, system: 0, idle: Math.max(0, at - started - busy) }] : [],
      memory: {
        total: heap?.limit ?? null,
        used: heap === null ? null : heap.used + assembly,
        app: heap?.used ?? null,
        wired: null,
        compressed: null,
        cached: null,
        swapUsed: null,
        pressure: heap?.limit ? Math.min(1, heap.used / heap.limit) : 0,
      },
      gpus: [],
      disk,
      network,
      power: this.browser.power,
      page: { load: this.browser.load, cores: globalThis.navigator?.hardwareConcurrency ?? 1 },
      processes: this.processes(heap, assembly, disk, network),
    };
  }

  private processes(
    heap: Heap | null,
    assembly: number,
    disk: Traffic,
    network: Traffic,
  ): readonly ProcessStat[] {
    const { meter, options } = this;
    const user = options.user();
    const own = { ...UNKNOWN, user, own: true } as const;
    const workOf = (owner: string) => {
      const work = meter.work.get(owner);
      return {
        cpuMs: meter.on ? (work?.ms ?? 0) : null,
        wakeups: meter.on ? (work?.calls ?? 0) : null,
      };
    };
    const threads = [...meter.workers.values()].map((worker): ProcessStat => {
      const parts = heap?.parts.filter(({ urls }) => urls.includes(worker.url)) ?? [];
      return {
        ...own,
        pid: WORKERS + worker.id,
        parent: PAGE_PID,
        name: worker.name || fileOf(worker.url),
        command: worker.url,
        kind: 'Worker',
        state: 'sleeping',
        started: worker.started,
        threads: 1,
        // Threads of the same script share what is measured of it.
        memory:
          parts.length === 0
            ? null
            : parts.reduce((sum, { bytes }) => sum + bytes, 0) /
              [...meter.workers.values()].filter(({ url }) => url === worker.url).length,
      };
    });
    const others = threads.reduce((sum, { memory }) => sum + (memory ?? 0), 0);
    const running = options.apps();
    for (const id of this.pids.keys())
      if (!running.some((app) => app.id === id)) this.pids.delete(id);
    return [
      {
        ...own,
        ...workOf(PAGE),
        pid: PAGE_PID,
        parent: 0,
        name: 'YuzuOS',
        command: globalThis.location?.href ?? '',
        kind: 'JavaScript',
        state: 'running',
        windowed: true,
        started: meter.started,
        threads: 1,
        memory: heap === null ? null : Math.max(0, heap.used - others),
        readBytes: disk.inBytes,
        writtenBytes: disk.outBytes,
        readOps: disk.inCount,
        writeOps: disk.outCount,
        receivedBytes: network.inBytes,
        receivedPackets: network.inCount,
        sentPackets: network.outCount,
      },
      ...(meter.memories.size > 0
        ? [
            {
              ...own,
              ...workOf(ENGINE),
              pid: ENGINE_PID,
              parent: PAGE_PID,
              name: 'KazumiGX',
              command: 'WebAssembly',
              kind: 'WebAssembly',
              state: 'running' as const,
              started: meter.started,
              memory: assembly,
            },
          ]
        : []),
      ...running.map((app): ProcessStat => {
        let known = this.pids.get(app.id);
        if (!known) {
          known = { pid: this.nextPid++, started: this.now() };
          this.pids.set(app.id, known);
        }
        return {
          ...own,
          ...workOf(app.id),
          ...known,
          parent: PAGE_PID,
          name: app.name,
          app: app.id,
          command: app.id,
          kind: 'JavaScript',
          state: 'sleeping',
          windowed: app.windows > 0,
        };
      }),
      ...threads,
    ];
  }

  private ownerOf(pid: number): string | undefined {
    if (pid === PAGE_PID) return PAGE;
    if (pid === ENGINE_PID) return ENGINE;
    return [...this.pids].find(([, known]) => known.pid === pid)?.[0];
  }

  readonly open = async (pid: number): Promise<OpenThings> => {
    const worker = this.meter.workers.get(pid - WORKERS);
    const urls = worker ? [worker.url] : pid === PAGE_PID ? [...this.loads.urls] : [];
    const isCode = (url: string): boolean => /\.(m?[jt]sx?|wasm)$/.test(fileOf(url));
    const sorted = (of: readonly string[]): readonly string[] => of.toSorted();
    return {
      denied: false,
      files: sorted(urls.filter((url) => !isCode(url))),
      libraries: sorted(urls.filter(isCode)),
      sockets: [],
    };
  };

  /** Listens for a second to all that the browser calls. */
  readonly sample = async (pid: number): Promise<string> => {
    const owner = this.ownerOf(pid);
    const calls: Call[] = [];
    const before = new Map([...this.meter.work].map(([name, { ms }]) => [name, ms]));
    const from = performance.now();
    const stop = this.meter.hear((call) => calls.push(call));
    await new Promise((done) => setTimeout(done, 1000));
    stop();
    const ms = performance.now() - from;
    if (owner === undefined) return 'A browser does not tell what a thread beside the page does.';
    const spent = (this.meter.work.get(owner)?.ms ?? 0) - (before.get(owner) ?? 0);
    const mine = calls.filter((call) => call.owner === owner);
    const kinds = [...new Set(mine.map(({ kind }) => kind))].map((kind) => {
      const times = mine.filter((call) => call.kind === kind).map((call) => call.ms);
      const all = times.reduce((sum, one) => sum + one, 0);
      return `  ${kind.padEnd(8)} ${String(times.length).padStart(6)}  ${all.toFixed(2).padStart(9)} ms  ${Math.max(
        ...times,
      )
        .toFixed(2)
        .padStart(9)} ms`;
    });
    return [
      `Listened: ${ms.toFixed(0)} ms`,
      `Main thread: ${spent.toFixed(2)} ms (${((spent / ms) * 100).toFixed(1)}%)`,
      ...(kinds.length > 0 ? ['', '  Called by    Calls     All      Longest', ...kinds] : []),
    ].join('\n');
  };

  readonly end = async (pid: number): Promise<EndResult> => {
    const worker = this.meter.workers.get(pid - WORKERS);
    if (worker) {
      worker.end();
      return 'done';
    }
    const app = [...this.pids].find(([, known]) => known.pid === pid)?.[0];
    if (app !== undefined) {
      this.options.quit(app);
      return 'done';
    }
    // The desktop and its engine are the page itself.
    return pid === PAGE_PID || pid === ENGINE_PID ? 'denied' : 'gone';
  };
}
