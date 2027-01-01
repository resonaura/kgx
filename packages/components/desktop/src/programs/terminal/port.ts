/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** One running shell or command, behind the lines of a terminal. */
export interface Pty {
  readonly write: (data: string) => void;
  /** Tells the program, which draws itself anew. */
  readonly resize: (cols: number, rows: number) => void;
  /** Ends it as when its window closes. */
  readonly end: () => void;
  readonly done: Promise<PtyEnd>;
  /** The name of what runs in the shell, or null when the shell waits for a command. */
  readonly busy?: () => Promise<string | null>;
  /** The folder that the shell is in, where the system tells it. */
  readonly folder?: () => Promise<string | null>;
}

export interface PtyEnd {
  readonly code: number;
  /** As `SIGKILL`, when a signal ended it. */
  readonly signal?: string;
}

export interface PtyOptions {
  readonly cols: number;
  readonly rows: number;
  readonly onData: (data: string | Uint8Array) => void;
  readonly folder?: string;
  /** Runs this in place of the shell of the person. */
  readonly command?: readonly string[];
}

/** What the terminal needs of the system. */
export interface TerminalPort {
  readonly open: (options: PtyOptions) => Pty;
  readonly copy: (text: string) => void;
  /** The text on the clipboard. Null where only the keyboard brings it. */
  readonly paste?: () => string | null | Promise<string | null>;
  readonly link: (url: string) => void;
  /** Runs lines without a terminal, with a text as their input, and gives what they write. */
  readonly run?: (lines: string, input: string, signal: AbortSignal) => Promise<string>;
  /** Written as `~` in titles. */
  readonly systemVolume?: string;
  readonly home?: string;
}
