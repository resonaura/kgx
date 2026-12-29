/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MailAttachment, MailBody, MailMessage, MailRole } from '@kgx/desktop/programs';
import type { Remote } from './remote.js';

export interface FarBox {
  /** Its path, or its id where the server has ids. */
  readonly box: string;
  readonly name: string;
  readonly parent: string | null;
  readonly role: MailRole | null;
  /** False for one that only gathers what is in others, or that holds nothing itself. */
  readonly own: boolean;
}
/** What is in a mailbox now, the newest of it. */
export interface FarLook {
  readonly era: string;
  /** The flags by the ids. */
  readonly rows: ReadonlyMap<string, string>;
  /** Whether one that is not in the rows has gone, or is only too old for them. */
  readonly tooOld: (id: string) => boolean;
}
export interface FarLetter extends Pick<
  MailMessage,
  'from' | 'to' | 'cc' | 'bcc' | 'reply' | 'subject' | 'at' | 'name' | 'after' | 'leave'
> {
  readonly id: string;
  readonly flags: string;
  readonly files: readonly MailAttachment[];
  readonly body: MailBody;
}
export type Place = Omit<Remote, 'flags' | 'account'>;

/** The server refuses one thing, but goes on with others. */
export class Refused extends Error {}

/** A server with mailboxes, whatever it speaks. */
export interface Far {
  readonly boxes: () => Promise<readonly FarBox[]>;
  readonly create: (name: string, parent: string | null) => Promise<string>;
  /** Gives back how the boxes are called from now on: those inside of it have other paths too. */
  readonly rename: (box: string, name: string) => Promise<(box: string) => string>;
  readonly drop: (box: string) => Promise<void>;
  /** Another word than before when something in the box may be another. */
  readonly stamp: (box: string) => Promise<string>;
  readonly look: (box: string) => Promise<FarLook>;
  readonly read: (box: string, ids: readonly string[]) => Promise<readonly FarLetter[]>;
  readonly file: (place: Place, file: MailAttachment) => Promise<Uint8Array | null>;
  /** The id of a message by its own name; the newest where there are several. */
  readonly find: (box: string, name: string) => Promise<Place | null>;
  readonly flag: (
    box: string,
    ids: readonly string[],
    flags: string,
    before: string,
  ) => Promise<void>;
  /** The new ids, in the same order; none where the server does not say. */
  readonly move: (box: string, ids: readonly string[], to: string) => Promise<readonly Place[]>;
  readonly remove: (box: string, ids: readonly string[]) => Promise<void>;
  /** Null where the server keeps a copy of what is sent by itself. */
  readonly add: (box: string, letter: Buffer, flags: string, at: number) => Promise<Place | null>;
  /** Whether what goes out is kept among the sent by the server itself. */
  readonly keepsSent: boolean;
  readonly closed: () => boolean;
  readonly close: () => void;
}
