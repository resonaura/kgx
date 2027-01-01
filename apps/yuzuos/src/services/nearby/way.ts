/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { NearbyFile, NearbyKind, NearbyWay } from '@kgx/desktop';

/** A device that one of the ways has found. */
export interface Found {
  /** Names it within its way. */
  readonly key: string;
  readonly name: string;
  readonly kind: NearbyKind;
  /** In the network. Two ways with one address lead to one device. */
  readonly address?: string;
}

/** A file or a folder that goes out. */
export interface OutFile {
  /** With `/` between the folders. Those of one folder follow it. */
  readonly name: string;
  readonly folder: boolean;
  readonly size: number;
  readonly type: string;
  /** Where it is on this computer. */
  readonly path?: string;
  readonly read: () => AsyncIterable<Uint8Array>;
}

export interface Outgoing {
  readonly files: readonly OutFile[];
  readonly signal: AbortSignal;
  /** Both people see these digits. */
  readonly code: (digits: string) => void;
  /** The other person has agreed. */
  readonly agreed: () => void;
  readonly moved: (bytes: number) => void;
  /** Asks the person here for a word that the other device wants; null when they do not say it. */
  readonly ask: () => Promise<string | null>;
}

export interface Offer {
  readonly from: { readonly name: string; readonly kind: NearbyKind };
  readonly files: readonly NearbyFile[];
  readonly link?: string;
  readonly code?: string;
}

/** What the person has agreed to take. */
export interface Taking {
  readonly signal: AbortSignal;
  /** Writes a file that has come; `limit` is the size that was told, if one was. */
  readonly file: (
    path: readonly string[],
    bytes: AsyncIterable<Uint8Array>,
    limit?: number,
  ) => Promise<void>;
  readonly folder: (path: readonly string[]) => Promise<void>;
  readonly done: () => void;
  readonly failed: (problem: string) => void;
}

/** What every way asks of the rest of the system. */
export interface Desk {
  readonly name: () => string;
  /** Asks the person. Null when they, or nobody, agreed. The sender may give up meanwhile. */
  readonly offer: (offer: Offer, gone: AbortSignal) => Promise<Taking | null>;
  /** The devices of this way are others now. */
  readonly changed: () => void;
  readonly report: (message: string) => void;
}

export interface Way {
  readonly way: NearbyWay;
  /** Whether others can find this computer. */
  readonly show: (on: boolean) => Promise<void>;
  /** Whether it looks for others. */
  readonly look: (on: boolean) => Promise<void>;
  readonly found: () => readonly Found[];
  readonly send: (key: string, what: Outgoing) => Promise<void>;
  /** The port that others reach it at, while they can. */
  readonly port?: number;
  readonly stop: () => Promise<void>;
}

/** The other person said no. */
export class DeclinedError extends Error {
  override readonly name = 'DeclinedError';

  constructor() {
    super('It was declined');
  }
}

/** What went wrong, in a sentence for the person. */
export class NearbyError extends Error {
  override readonly name = 'NearbyError';
}

/** Names from the network: short, and without signs that draw something else. */
export const cleanName = (name: string): string =>
  name
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, 63);

export const kindOfModel = (model: string): NearbyKind =>
  /phone|pixel|galaxy/i.test(model)
    ? 'phone'
    : /ipad|tablet|\btab\b/i.test(model)
      ? 'tablet'
      : /mac|book|desktop|linux|windows|pc|yuzu/i.test(model)
        ? 'computer'
        : 'other';
