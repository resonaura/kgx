/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Dial, Server } from './dial.js';
import { Wire } from './wire.js';

interface Answer {
  readonly code: number;
  readonly lines: readonly string[];
}

async function answer(wire: Wire): Promise<Answer> {
  const lines: string[] = [];
  for (;;) {
    const line = (await wire.read()).toString('utf8');
    const [, code, more, text = ''] = /^(\d{3})([ -]?)(.*)$/.exec(line) ?? [];
    if (code === undefined) throw new Error('The server for outgoing mail answers with no code.');
    lines.push(text);
    if (more !== '-') return { code: Number(code), lines };
  }
}

/** What the server says without the numbers that it puts before each line. */
const reasonOf = ({ code, lines }: Answer): string =>
  lines
    .map((line) => line.replace(/^\d\.\d+\.\d+ /, ''))
    .join(' ')
    .trim() || `The server answers with ${code}.`;

export interface SmtpOptions {
  readonly dial: Dial;
  readonly server: Server;
  readonly user: string;
  readonly password: string;
}

/** A connection that a letter goes out over. It is open for one letter only. */
export class Smtp {
  private abilities: ReadonlyMap<string, string> = new Map();
  private constructor(private readonly wire: Wire) {}

  static async open({ dial, server, user, password }: SmtpOptions): Promise<Smtp> {
    const { host, secure } = server;
    const smtp = new Smtp(new Wire(await dial.open(server), host));
    try {
      await smtp.expect(await answer(smtp.wire), 220);
      await smtp.greet();
      if (secure === 'start') {
        if (!smtp.abilities.has('STARTTLS')) throw new Error(`${host} has no STARTTLS.`);
        await smtp.ask('STARTTLS', 220);
        await smtp.wire.change((line) => dial.secure(line, host));
        await smtp.greet();
      }
      await smtp.enter(user, password);
      return smtp;
    } catch (error) {
      smtp.wire.close();
      throw error;
    }
  }

  private expect(given: Answer, ...codes: readonly number[]): Answer {
    if (!codes.includes(given.code)) throw new Error(reasonOf(given));
    return given;
  }
  private async ask(line: string, ...codes: readonly number[]): Promise<Answer> {
    this.wire.write(`${line}\r\n`);
    return this.expect(await answer(this.wire), ...codes);
  }
  private async greet(): Promise<void> {
    // The name of the computer is nobody's business.
    const { lines } = await this.ask('EHLO [127.0.0.1]', 250);
    this.abilities = new Map(
      lines.slice(1).map((line) => {
        const [name = '', ...rest] = line.trim().split(/[ =]/);
        return [name.toUpperCase(), rest.join(' ').toUpperCase()];
      }),
    );
  }
  private async enter(user: string, password: string): Promise<void> {
    const ways = this.abilities.get('AUTH')?.split(' ') ?? [];
    const coded = (text: string): string => Buffer.from(text).toString('base64');
    if (ways.includes('PLAIN'))
      await this.ask(`AUTH PLAIN ${coded(`\0${user}\0${password}`)}`, 235);
    else if (ways.includes('LOGIN')) {
      await this.ask('AUTH LOGIN', 334);
      await this.ask(coded(user), 334);
      await this.ask(coded(password), 235);
    } else throw new Error('The server for outgoing mail takes no password.');
  }

  /** Gives the letter to the server, for all of these people or for none. */
  async send(from: string, to: readonly string[], letter: Buffer): Promise<void> {
    const most = Number(this.abilities.get('SIZE') ?? 0);
    if (most > 0 && letter.length > most) throw new Error('This message is too large.');
    const plain = [from, ...to].every((one) => /^[\x21-\x7e]+$/.test(one));
    if (!plain && !this.abilities.has('SMTPUTF8'))
      throw new Error('The server for outgoing mail takes only Latin letters in addresses.');
    const how = `${most > 0 ? ` SIZE=${letter.length}` : ''}${plain ? '' : ' SMTPUTF8'}`;
    await this.ask(`MAIL FROM:<${from}>${how}`, 250);
    for (const one of to) await this.ask(`RCPT TO:<${one}>`, 250, 251);
    await this.ask('DATA', 354);
    // A line of one point ends the letter, so those of the letter itself get another point.
    const text = letter.toString('latin1').replaceAll(/^\./gm, '..');
    this.wire.write(Buffer.from(`${text}${text.endsWith('\r\n') ? '' : '\r\n'}.\r\n`, 'latin1'));
    this.expect(await answer(this.wire), 250);
  }

  close(): void {
    try {
      this.wire.write('QUIT\r\n');
    } catch {
      // It is closed already, which is all that is wanted.
    }
    this.wire.close();
  }
}
