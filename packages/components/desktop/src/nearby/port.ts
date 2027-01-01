/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../core/ports.js';

/** The languages that devices nearby speak: of Apple, of LocalSend, of Android and of Bluetooth. */
export type NearbyWay = 'air' | 'localsend' | 'quick' | 'bluetooth';
export const NEARBY_WAYS: readonly NearbyWay[] = ['air', 'quick', 'localsend', 'bluetooth'];
export type NearbyKind = 'computer' | 'phone' | 'tablet' | 'other';
/** Who may find this computer. Nothing is ever taken without a question. */
export type NearbyVisible = 'off' | 'while' | 'everyone';
/** How long `while` lasts. */
export const NEARBY_WHILE_MS = 10 * 60_000;

export interface NearbyPeer {
  readonly id: string;
  readonly name: string;
  readonly kind: NearbyKind;
  /** The best one first. */
  readonly ways: readonly NearbyWay[];
}

export interface NearbyFile {
  readonly name: string;
  /** In bytes; left out where the other side does not say. */
  readonly size?: number;
}

export type NearbyStep =
  /** The other person is asked. */
  | 'waiting'
  /** The person here is asked. */
  | 'asking'
  | 'moving'
  | 'done'
  | 'declined'
  | 'stopped'
  | 'failed';

export interface NearbyTransfer {
  readonly id: string;
  readonly direction: 'in' | 'out';
  readonly peer: { readonly name: string; readonly kind: NearbyKind };
  readonly way: NearbyWay;
  readonly files: readonly NearbyFile[];
  /** A page of the web that came or goes in the place of files. */
  readonly link?: string;
  readonly step: NearbyStep;
  readonly moved: number;
  /** 0 while it is not known. */
  readonly total: number;
  /** Both people see the same digits when nobody stands between them. */
  readonly code?: string;
  readonly problem?: string;
  /** What came, by its path here. */
  readonly saved?: readonly string[];
}

export interface NearbyWishes {
  readonly visible: NearbyVisible;
  /** When `while` ends, in milliseconds of the clock. */
  readonly until?: number;
  /** What others see. The name of the computer where it is empty. */
  readonly name: string;
  readonly ways: Readonly<Record<NearbyWay, boolean>>;
}

export const NEARBY: NearbyWishes = {
  visible: 'off',
  name: '',
  ways: { air: true, quick: true, localsend: true, bluetooth: true },
};

export interface NearbyState {
  readonly wishes: NearbyWishes;
  /** The name that others see now. */
  readonly name: string;
  /** Why a way does not work here, as a sentence. One that works is not in it. */
  readonly missing: Readonly<Partial<Record<NearbyWay, string>>>;
  /** Something keeps others from reaching this computer, and `unblock` takes it away. */
  readonly blocked: boolean;
  readonly looking: boolean;
  readonly peers: readonly NearbyPeer[];
  /** The newest first. */
  readonly transfers: readonly NearbyTransfer[];
}

export interface NearbyPort extends Port<NearbyState> {
  /** Looks for others until the answer is called. */
  readonly look: () => () => void;
  readonly send: (peer: string, files: readonly string[]) => void;
  readonly answer: (transfer: string, accept: boolean) => void;
  /** Stops it, or takes one that is over off the list. */
  readonly drop: (transfer: string) => void;
  readonly change: (patch: Partial<NearbyWishes>) => void;
  readonly unblock?: () => Promise<void>;
}

export const isOver = ({ step }: Pick<NearbyTransfer, 'step'>): boolean =>
  step === 'done' || step === 'declined' || step === 'stopped' || step === 'failed';

/** Whether others can see this computer at this moment. */
export const isVisible = ({ visible, until }: NearbyWishes, now: number): boolean =>
  visible === 'everyone' || (visible === 'while' && until !== undefined && until > now);

/** What was kept, or came from another program. Whatever is not understood is as at the start. */
export function readNearby(value: unknown): NearbyWishes {
  if (typeof value !== 'object' || value === null) return NEARBY;
  const given: Partial<Record<string, unknown>> = Object.fromEntries(Object.entries(value));
  const { visible, until, name, ways } = given;
  const told: Partial<Record<string, unknown>> =
    typeof ways === 'object' && ways !== null ? Object.fromEntries(Object.entries(ways)) : {};
  const on = (way: NearbyWay): boolean => told[way] !== false;
  return {
    visible: visible === 'while' || visible === 'everyone' ? visible : 'off',
    ...(typeof until === 'number' && Number.isFinite(until) ? { until } : {}),
    name: typeof name === 'string' ? name.replace(/\p{Cc}/gu, '').slice(0, 63) : '',
    ways: {
      air: on('air'),
      quick: on('quick'),
      localsend: on('localsend'),
      bluetooth: on('bluetooth'),
    },
  };
}
