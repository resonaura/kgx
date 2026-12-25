/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Run by the tests in the runtime of the programs: a real shell behind a real terminal. */
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPty } from '../../src/services/terminal.js';

const home = realpathSync(mkdtempSync(join(tmpdir(), 'yuzuos-pty-')));
const env = { PATH: process.env.PATH, HOME: home, SHELL: '/bin/sh', PS1: '> ' };
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
let out = '';
const open = (command?: readonly string[]) =>
  openPty(
    {
      cols: 77,
      rows: 22,
      onData: (data) => {
        out += typeof data === 'string' ? data : new TextDecoder().decode(data);
      },
      ...(command ? { command } : {}),
    },
    { env, home },
  );
async function until(test: () => boolean | Promise<boolean>): Promise<void> {
  for (let count = 0; count < 200; count += 1) {
    if (await test()) return;
    await wait(20);
  }
  throw new Error(`It did not come: ${JSON.stringify(out)}`);
}

const shell = open();
const result: Record<string, unknown> = {};
shell.write('stty size; pwd; echo "is $TERM."\r');
await until(() => out.includes('is xterm-256color.'));
result.first = [out.includes('22 77'), out.includes(home)];

shell.write("trap 'echo changed' WINCH\r");
shell.resize(100, 30);
shell.write('stty size\r');
await until(() => out.includes('30 100'));
result.idle = await shell.busy?.();

shell.write('sleep 60\r');
await until(async () => (await shell.busy?.()) === 'sleep');
const from = Date.now();
shell.write('\x03');
await until(async () => (await shell.busy?.()) === null);
result.interrupted = Date.now() - from < 2000;
shell.write('echo code $?\r');
await until(() => out.includes('code 130'));

// The size reaches a program that has the whole screen, as a signal.
shell.write('sh -c \'trap "stty size; exit" WINCH; echo ready; while :; do sleep 0.05; done\'\r');
await until(() => out.includes('\nready') || out.includes('\rready'));
shell.resize(90, 25);
await until(() => out.includes('25 90'));

// Ctrl+Z stops, and `fg` goes on.
shell.write('sleep 61\r');
await until(async () => (await shell.busy?.()) === 'sleep');
shell.write('\x1a');
await until(async () => (await shell.busy?.()) === null);
shell.write('fg\r');
await until(async () => (await shell.busy?.()) === 'sleep');
shell.write('\x1c');
await until(async () => (await shell.busy?.()) === null);
shell.write('exit 3\r');
result.end = await shell.done;

out = '';
result.command = await open(['/bin/echo', 'last words']).done;
result.words = out.includes('last words');
const closed = open(['/bin/sleep', '60']);
await wait(50);
closed.end();
result.closed = await closed.done;
result.missing = await open(['/no/such/program']).done.then(
  () => 'started',
  () => 'failed',
);
console.log(JSON.stringify(result));
process.exit(0);
