/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Said } from '../../locale/phrase.js';
import type { Incoming } from './library/change.js';
import type { Account, Attachment, Body, MailLibrary, Message } from './library/types.js';

/** Texts and files of messages. There may be thousands, so only the one that is read is loaded. */
export interface MailBodies {
  readonly read: (message: Message) => Promise<Body | null>;
  readonly write: (id: string, body: Body) => Promise<void>;
  /** Null where it is not there, as after a server threw it away. */
  readonly file: (message: Message, file: Attachment) => Promise<Uint8Array | null>;
  readonly putFile: (id: string, file: string, bytes: Uint8Array) => Promise<void>;
  /** Forgets all of these messages. */
  readonly remove: (ids: readonly string[]) => Promise<void>;
  /** The messages that have these words in their text. */
  readonly find: (words: string, signal: AbortSignal) => Promise<readonly string[]>;
}

export interface OutgoingFile extends Attachment {
  readonly bytes: Uint8Array;
}
/** What the library keeps of a file; its bytes are elsewhere. */
export const plainFile = ({ id, name, type, size, inside }: Attachment): Attachment => ({
  id,
  name,
  type,
  size,
  inside,
});
/** A letter that goes out. */
export interface Outgoing {
  readonly account: Account;
  readonly message: Message;
  readonly body: Body;
  readonly files: readonly OutgoingFile[];
}

export interface Progress {
  readonly said: Said;
  readonly account: string;
  /** From 0 to 1; null where nobody knows. */
  readonly part: number | null;
}

/** What servers have to say. */
export interface Fetched {
  readonly mailboxes?: MailLibrary['mailboxes'];
  readonly incoming: readonly Incoming[];
  /** What is another on the server, such as what was read on a phone. */
  readonly changed: readonly (Pick<Message, 'id'> & Partial<Message>)[];
  readonly gone: readonly string[];
}

export interface MailServer {
  /** Asks one account for what is new. */
  readonly fetch: (
    account: Account,
    library: MailLibrary,
    progress: (progress: Progress) => void,
    signal: AbortSignal,
  ) => Promise<Fetched>;
  /** Resolves once the server has taken the letter. */
  readonly send: (letter: Outgoing) => Promise<void>;
  /** Tells the servers what the person did: read, flagged, moved or threw away. */
  readonly tell?: (before: MailLibrary, after: MailLibrary) => void;
  /** Calls when a server says by itself that something is new. */
  readonly watch?: (account: Account, news: () => void) => () => void;
}

export interface PickedFile {
  readonly name: string;
  readonly type: string;
  readonly bytes: Uint8Array;
}

export interface MailHost {
  readonly bodies: MailBodies;
  readonly accounts?: {
    readonly kinds: readonly Account['kind'][];
    /** Rejects with the reason when the servers do not let the person in. */
    readonly check?: (account: Account, password: string) => Promise<void>;
    /** Keeps a password in the place that the system has for secrets; null forgets it. */
    readonly keep?: (account: string, password: string | null) => Promise<void>;
  };
  readonly server: MailServer;
  /** Shows a window for this draft. */
  readonly compose: (draft: string) => void;
  readonly pick: (what: 'files' | 'pictures') => Promise<readonly PickedFile[]>;
  /** False when the person changed their mind. */
  readonly save: (files: readonly PickedFile[]) => Promise<boolean>;
  readonly print?: (html: string, title: string) => void;
  readonly openLink: (url: string) => void;
  readonly copy: (text: string) => void;
  readonly paste: () => Promise<string | null>;
  /** A picture from elsewhere as a data URL, fetched without telling who asks. */
  readonly picture: (url: string, protect: boolean) => Promise<string | null>;
  /** The same picture with sides no longer than this. */
  readonly shrink: (file: PickedFile, side: number) => Promise<PickedFile>;
  readonly sound: (what: 'sent' | 'new') => void;
}
