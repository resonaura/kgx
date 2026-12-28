/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type ProcessState = 'running' | 'sleeping' | 'waiting' | 'stopped' | 'zombie' | 'idle';

/**
 * A process as the system tells of it. What counts up does so from its start, and the monitor makes
 * rates of two readings. `null` is for what the system does not tell this person.
 */
export interface ProcessStat {
  readonly pid: number;
  readonly parent: number;
  readonly name: string;
  /** The program of the desktop it belongs to, for its icon. */
  readonly app?: string;
  readonly user: string;
  /** Whether it is of the person who looks. */
  readonly own: boolean;
  readonly command: string;
  readonly path: string | null;
  /** The machine code it is of, or what runs it, such as `x86_64` or `Flatpak`. */
  readonly kind: string;
  readonly state: ProcessState;
  readonly responding: boolean;
  readonly windowed: boolean;
  readonly keepsAwake: boolean;
  readonly throttled: boolean;
  readonly started: number;
  readonly threads: number | null;
  readonly nice: number | null;
  readonly cpuMs: number | null;
  readonly gpuMs: number | null;
  readonly wakeups: number | null;
  readonly switches: number | null;
  readonly minorFaults: number | null;
  readonly majorFaults: number | null;
  /** What it alone needs, its part of what it shares among that. */
  readonly memory: number | null;
  readonly resident: number | null;
  readonly virtual: number | null;
  readonly shared: number | null;
  readonly swap: number | null;
  readonly descriptors: number | null;
  readonly readBytes: number | null;
  readonly writtenBytes: number | null;
  readonly readOps: number | null;
  readonly writeOps: number | null;
  readonly sentBytes: number | null;
  readonly receivedBytes: number | null;
  readonly sentPackets: number | null;
  readonly receivedPackets: number | null;
}

/** Milliseconds since the start of the system. */
export interface CpuTimes {
  readonly user: number;
  readonly system: number;
  readonly idle: number;
}

export interface MemoryStat {
  readonly total: number | null;
  readonly used: number | null;
  readonly app: number | null;
  readonly wired: number | null;
  /** `null` where nothing is compressed. */
  readonly compressed: number | null;
  readonly cached: number | null;
  readonly swapUsed: number | null;
  /** From 0 to 1: how much the system struggles for memory, not how full it is. */
  readonly pressure: number;
}

export interface GpuStat {
  readonly id: string;
  readonly name: string;
  readonly kind: 'integrated' | 'discrete';
  /** From 0 to 1. */
  readonly busy: number;
  readonly memoryUsed: number | null;
  readonly memoryTotal: number | null;
}

/** Counts of what went in and out, since the start of the system. */
export interface Traffic {
  readonly inBytes: number | null;
  readonly outBytes: number | null;
  readonly inCount: number | null;
  readonly outCount: number | null;
}

/** What a page may know of the computer that it is on. */
export interface PageStat {
  /** How busy the processor of the computer is, in the words of the browser. */
  readonly load: 'nominal' | 'fair' | 'serious' | 'critical' | null;
  readonly cores: number;
}

export interface PowerStat {
  /** `null` where the system does not tell. */
  readonly source: 'ac' | 'battery' | null;
  /** From 0 to 100; `null` without a battery. */
  readonly charge: number | null;
  readonly charging: boolean;
  /** Until it is empty, or full while it charges. */
  readonly minutes: number | null;
  readonly watts: number | null;
}

/** All that is read at one moment. */
export interface Reading {
  readonly at: number;
  /** One for each logical core. */
  readonly cores: readonly CpuTimes[];
  readonly memory: MemoryStat;
  readonly gpus: readonly GpuStat[];
  /** What goes in is read, what goes out is written. */
  readonly disk: Traffic;
  readonly network: Traffic;
  readonly power: PowerStat;
  /** There where only a page is measured: its one core is then the thread that draws it. */
  readonly page?: PageStat;
  readonly processes: readonly ProcessStat[];
}

export interface SocketStat {
  readonly protocol: 'tcp' | 'udp' | 'unix';
  readonly local: string;
  readonly remote: string | null;
  readonly state: string | null;
}

/** What a process has open; it is read only for a window that shows it. */
export interface OpenThings {
  readonly files: readonly string[];
  readonly libraries: readonly string[];
  readonly sockets: readonly SocketStat[];
  /** The system does not tell this person of it. */
  readonly denied: boolean;
}

/** `denied` is for a process of somebody else: it needs the word of an administrator. */
export type EndResult = 'done' | 'denied' | 'gone';

/** Where the monitor gets its numbers from. A reading is made away from what draws the windows. */
export interface SystemMonitorBackend {
  /** Reads now and then every so often, until the returned function is called. */
  readonly watch: (everyMs: number, listener: (reading: Reading) => void) => () => void;
  readonly open: (pid: number) => Promise<OpenThings>;
  /** What its threads do now, as a text. */
  readonly sample: (pid: number) => Promise<string>;
  readonly end: (pid: number, force: boolean) => Promise<EndResult>;
  /** The same for a process of somebody else, with the password of an administrator. */
  readonly endAsAdmin?: (
    pid: number,
    force: boolean,
    password: string,
  ) => Promise<EndResult | 'wrong'>;
}
