/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { rm } from 'node:fs/promises';
import { connect, createServer, type Server, type Socket } from 'node:net';
import type { SpeechPort } from '@kgx/desktop';
import { askOf, read, write } from './wire.js';

const answers = (path: string): Promise<boolean> =>
  new Promise((done) => {
    const socket = connect(path);
    socket.once('connect', () => {
      socket.destroy();
      done(true);
    });
    socket.once('error', () => done(false));
  });
const listen = (server: Server, path: string): Promise<void> =>
  new Promise((done, failed) => {
    server.once('error', failed);
    server.listen(path, () => {
      server.off('error', failed);
      done();
    });
  });

/**
 * Lets the voice speak for all programs, one at a time: who speaks last is heard. `rest` is called
 * when nobody has spoken for so long. Undefined where another one does it already.
 */
export async function serveVoice(options: {
  readonly path: string;
  readonly speech: SpeechPort;
  readonly restMs: number;
  readonly rest: () => void;
}): Promise<{ readonly close: () => void } | undefined> {
  const { path, speech, restMs, rest } = options;
  let owner: Socket | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = 0;
  const later = (): void => {
    clearTimeout(timer);
    if (busy === 0) timer = setTimeout(rest, restMs);
  };
  const server = createServer((socket) => {
    const hush = (): void => {
      if (owner !== socket) return;
      owner = undefined;
      speech.stop();
    };
    socket.on('error', () => socket.destroy());
    socket.on('close', hush);
    read(socket, (value) => {
      const ask = askOf(value);
      if (!ask) return void socket.destroy();
      if (ask.type === 'stop') return hush();
      const { id, what } = ask;
      owner = socket;
      busy += 1;
      clearTimeout(timer);
      speech
        .speak(what)
        .then(
          (heard) => write(socket, { id, heard }),
          (error: unknown) =>
            write(socket, { id, error: error instanceof Error ? error.message : String(error) }),
        )
        .finally(() => {
          busy -= 1;
          later();
        });
    });
  });
  try {
    await listen(server, path);
  } catch (error) {
    if (await answers(path)) return undefined;
    // One that ended badly has left it behind.
    await rm(path, { force: true });
    await listen(server, path).catch(() => {
      throw error;
    });
  }
  later();
  return {
    close: () => {
      clearTimeout(timer);
      server.close();
    },
  };
}
