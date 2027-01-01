/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { connect, type Socket } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createValue, type SpeechPort, type SpeechState, type Utterance } from '@kgx/desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { systemFolder } from '../../apps/folders.js';
import { answerOf, read, write } from './wire.js';

const TRIES = 60;
const BETWEEN_MS = 100;

/** Starts the process of the voice, which lives on without the program that needed it first. */
export function startVoice(report: (error: unknown) => void, env: Env = process.env): void {
  const hereUrl: string | undefined = import.meta.url;
  const main =
    systemFolder(env, 'src/services/speech/main.ts') ??
    (hereUrl ? fileURLToPath(new URL('./main.ts', hereUrl)) : undefined);
  if (!main) {
    report(new Error('Voice service entrypoint could not be located.'));
    return;
  }
  // It outlives whoever reads what that program says; its errors come back as answers.
  const child = spawn(process.execPath, [main], { detached: true, stdio: 'ignore' });
  child.once('error', report);
  child.unref();
}

const reach = (path: string): Promise<Socket | undefined> =>
  new Promise((done) => {
    const socket = connect(path);
    const failed = (): void => done(undefined);
    socket.once('error', failed);
    socket.once('connect', () => {
      socket.off('error', failed);
      done(socket);
    });
  });
const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

class Gone extends Error {}

/** Speaks through the process of the voice, and starts it when it is not there. */
export class RemoteSpeech implements SpeechPort {
  private readonly value = createValue<SpeechState>({ voices: [], speaking: false });
  readonly state = this.value.state;
  readonly subscribe = this.value.subscribe;
  private line: Promise<Socket> | undefined;
  private turn = 0;
  private waiting:
    { readonly id: number; heard(whole: boolean): void; failed(error: Error): void } | undefined;

  constructor(
    private readonly path: string,
    private readonly start: () => void,
  ) {}

  private open(): Promise<Socket> {
    const opening = async (): Promise<Socket> => {
      let socket = await reach(this.path);
      if (!socket) this.start();
      for (let turn = 0; !socket && turn < TRIES; turn += 1) {
        await wait(BETWEEN_MS);
        socket = await reach(this.path);
      }
      if (!socket) throw new Error('The voice does not start.');
      // It keeps no program running.
      socket.unref();
      socket.on('error', () => undefined);
      socket.on('close', () => {
        this.line = undefined;
        this.waiting?.failed(new Gone('The voice has ended.'));
      });
      read(socket, (value) => {
        const answer = answerOf(value);
        if (!answer || answer.id !== this.waiting?.id) return;
        if (answer.error === undefined) this.waiting.heard(answer.heard === true);
        else this.waiting.failed(new Error(answer.error));
      });
      return socket;
    };
    if (!this.line) {
      const now = opening();
      this.line = now;
      now.catch(() => (this.line = undefined));
    }
    return this.line;
  }

  private async ask(id: number, what: Utterance): Promise<boolean> {
    const socket = await this.open();
    if (id !== this.turn) return false;
    return new Promise((heard, failed) => {
      this.waiting = { id, heard, failed };
      write(socket, { type: 'speak', id, what });
    });
  }

  readonly speak = async (what: Utterance): Promise<boolean> => {
    this.stop();
    const id = this.turn;
    this.value.set((state) => ({ ...state, speaking: true }));
    try {
      return await this.ask(id, what).catch((error: unknown) => {
        // It may have gone to rest just now.
        if (error instanceof Gone && id === this.turn) return this.ask(id, what);
        throw error;
      });
    } finally {
      if (id === this.turn) {
        this.waiting = undefined;
        this.value.set((state) => ({ ...state, speaking: false }));
      }
    }
  };

  readonly stop = (): void => {
    this.turn += 1;
    const { waiting } = this;
    this.waiting = undefined;
    if (!this.value.state().speaking) return;
    this.value.set((state) => ({ ...state, speaking: false }));
    waiting?.heard(false);
    void this.line?.then(
      (socket) => write(socket, { type: 'stop' }),
      () => undefined,
    );
  };
}
