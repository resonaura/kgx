/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { duplexPair, type Duplex } from 'node:stream';
import type { Dial } from '../../src/services/mail/dial.js';
import { Lines } from './imap.js';

/** A server that takes letters, and keeps what it got. */
export class FakeSmtp {
  readonly got: { readonly from: string; readonly to: readonly string[]; readonly raw: string }[] =
    [];
  readonly said: string[] = [];
  refuses = '';
  start = false;
  secured = 0;

  readonly dial: Dial = {
    open: async () => {
      const [here, there] = duplexPair();
      void this.serve(there);
      return here;
    },
    secure: async (line) => {
      this.secured += 1;
      return line;
    },
  };

  private async serve(line: Duplex): Promise<void> {
    const lines = new Lines(line);
    const say = (text: string): void => void line.write(`${text}\r\n`);
    let from = '';
    let to: string[] = [];
    say('220 ready');
    for (;;) {
      const command = await lines.line();
      if (command === null) return;
      this.said.push(command);
      if (command.startsWith('EHLO')) {
        say('250-hello');
        if (this.start) say('250-STARTTLS');
        say('250-SIZE 1000000');
        say('250 AUTH PLAIN LOGIN');
      } else if (command === 'STARTTLS') {
        this.start = false;
        say('220 go');
      } else if (command.startsWith('AUTH PLAIN ')) {
        const secret = Buffer.from(command.slice(11), 'base64').toString().split('\0')[2];
        say(secret === 'let me in' ? '235 welcome' : '535 5.7.8 Wrong name or password');
      } else if (command.startsWith('MAIL FROM:')) {
        from = /<(.*)>/.exec(command)?.[1] ?? '';
        to = [];
        say('250 ok');
      } else if (command.startsWith('RCPT TO:')) {
        const one = /<(.*)>/.exec(command)?.[1] ?? '';
        if (one === this.refuses) say('550 5.1.1 Nobody is called so');
        else {
          to.push(one);
          say('250 ok');
        }
      } else if (command === 'DATA') {
        say('354 go on');
        const all: string[] = [];
        for (let one = await lines.line(); one !== null && one !== '.'; one = await lines.line())
          all.push(one.startsWith('.') ? one.slice(1) : one);
        this.got.push({ from, to, raw: `${all.join('\r\n')}\r\n` });
        say('250 taken');
      } else say(command === 'QUIT' ? '221 bye' : '250 ok');
    }
  }
}
