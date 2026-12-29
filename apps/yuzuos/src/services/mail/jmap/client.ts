/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Server } from '../dial.js';
import { Refused } from '../far.js';

export type Fetch = typeof fetch;
export interface JmapOptions {
  readonly server: Server;
  readonly user: string;
  readonly password: string;
  readonly fetch?: Fetch;
}
export type Json = Readonly<Record<string, unknown>>;
export const isJson = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const json = (value: unknown): Json => (isJson(value) ? value : {});
export const text = (value: unknown): string => (typeof value === 'string' ? value : '');
export const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);

const CORE = 'urn:ietf:params:jmap:core';
const MAIL = 'urn:ietf:params:jmap:mail';
const SUBMIT = 'urn:ietf:params:jmap:submission';
const WAIT = 60_000;

interface Session {
  readonly api: string;
  readonly download: string;
  readonly upload: string;
  readonly events: string;
  readonly account: string;
}

/** Only a secure page may be told the password. */
function secure(address: string, base: string): string {
  const url = new URL(address, base);
  if (url.protocol !== 'https:') throw new Error('The server wants to talk where others listen.');
  // The braces of a pattern stay as they are.
  return url.href.replaceAll('%7B', '{').replaceAll('%7D', '}');
}

/** Speaks JMAP (RFC 8620) with one server. */
export class Jmap {
  private constructor(
    private readonly fetch: Fetch,
    private readonly key: string,
    private readonly session: Session,
  ) {}

  static async open({ server, user, password, fetch: ask = fetch }: JmapOptions): Promise<Jmap> {
    const coded = Buffer.from(`${user}:${password}`).toString('base64');
    const port = server.port === 443 ? '' : `:${server.port}`;
    const first = `https://${server.host}${port}/.well-known/jmap`;
    // Some take a password, others a key that the person has made for this program.
    for (const key of [`Basic ${coded}`, `Bearer ${password}`]) {
      let address = first;
      for (let steps = 0; steps < 5; steps += 1) {
        const answer = await ask(address, {
          headers: { authorization: key, accept: 'application/json' },
          redirect: 'manual',
          signal: AbortSignal.timeout(WAIT),
        });
        const next = answer.headers.get('location');
        if (answer.status >= 300 && answer.status < 400 && next !== null) {
          address = secure(next, address);
          continue;
        }
        if (answer.status === 401 || answer.status === 403) break;
        if (!answer.ok) throw new Error(`${server.host} answers with ${answer.status}.`);
        const said = json(await answer.json());
        const account = text(json(said.primaryAccounts)[MAIL]);
        if (account === '') throw new Error(`${server.host} has no mail for this person.`);
        return new Jmap(ask, key, {
          api: secure(text(said.apiUrl), address),
          download: secure(text(said.downloadUrl), address),
          upload: secure(text(said.uploadUrl), address),
          events: said.eventSourceUrl ? secure(text(said.eventSourceUrl), address) : '',
          account,
        });
      }
    }
    throw new Error('The user name or the password is not right.');
  }

  private async ask(url: string, options: RequestInit = {}): Promise<Response> {
    const answer = await this.fetch(url, {
      signal: AbortSignal.timeout(WAIT),
      ...options,
      headers: { authorization: this.key, ...Object.fromEntries(new Headers(options.headers)) },
      redirect: 'error',
    });
    if (!answer.ok) throw new Error(`The server answers with ${answer.status}.`);
    return answer;
  }

  /** Calls methods one after another; a later one can name what an earlier one has found. */
  async call(
    ...calls: readonly (readonly [method: string, given: Json])[]
  ): Promise<readonly Json[]> {
    const { api, account } = this.session;
    const using = calls.some(
      ([name]) => name.startsWith('EmailSubmission') || name.startsWith('Identity'),
    )
      ? [CORE, MAIL, SUBMIT]
      : [CORE, MAIL];
    const methodCalls = calls.map(([name, given], at) => [
      name,
      { accountId: account, ...given },
      String(at),
    ]);
    const answer = await this.ask(api, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ using, methodCalls }),
    });
    const said = list(json(await answer.json()).methodResponses).map(list);
    return calls.map((_, at) => {
      const own = said.find(([, , id]) => id === String(at));
      const [name, value] = own ?? [];
      const result = json(value);
      if (own === undefined || name === 'error')
        throw new Refused(text(result.description) || text(result.type) || 'The server refuses.');
      return result;
    });
  }

  private fill(pattern: string, words: Readonly<Record<string, string>>): string {
    return pattern.replaceAll(/\{(\w+)\}/g, (_, name: string) =>
      encodeURIComponent(words[name] ?? ''),
    );
  }
  async download(blob: string, name: string, type: string): Promise<Uint8Array> {
    const { download, account } = this.session;
    const url = this.fill(download, { accountId: account, blobId: blob, name, type });
    return new Uint8Array(await (await this.ask(url)).arrayBuffer());
  }
  async upload(bytes: Buffer): Promise<string> {
    const { upload, account } = this.session;
    const answer = await this.ask(this.fill(upload, { accountId: account }), {
      method: 'POST',
      headers: { 'content-type': 'message/rfc822' },
      body: new Uint8Array(bytes),
    });
    return text(json(await answer.json()).blobId);
  }

  /** Waits until something is another; false where the server does not tell. */
  async listen(signal: AbortSignal): Promise<boolean> {
    const { events } = this.session;
    if (events === '') return false;
    const url = this.fill(events, { types: 'Email,Mailbox', closeafter: 'state', ping: '60' });
    const answer = await this.ask(url, { headers: { accept: 'text/event-stream' }, signal });
    let line = '';
    for await (const part of answer.body?.pipeThrough(new TextDecoderStream()) ?? []) {
      line = (line + part).slice(-20_000);
      if (/^event: ?state\b/m.test(line)) return true;
    }
    return true;
  }
}
