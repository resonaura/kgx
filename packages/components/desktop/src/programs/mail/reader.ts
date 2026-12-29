/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../core/value.js';
import type { Said } from '../../locale/phrase.js';
import { paperOf, type Paper } from './html/paper.js';
import { safe } from './library/letter.js';
import { files } from './library/query.js';
import type { Attachment, Body, Message } from './library/types.js';
import type { MailSession } from './session.js';

export interface Reading {
  readonly body: Body | null;
  readonly paper: Paper;
  /** Pictures of the letter by what it calls them. */
  readonly pictures: Readonly<Record<string, string>>;
  /** Pictures from elsewhere are shown. */
  readonly remote: boolean;
  readonly trouble: Said | null;
}

const PLAIN: Paper = { parts: [], own: false, behind: null, remote: [], trackers: 0 };
const MOST = 60;

/** Plain text, as a page: each line is one, and quotes lie deeper. */
export function plainPage(text: string): string {
  const out: string[] = [];
  let deep = 0;
  for (const line of text.replaceAll('\r\n', '\n').split('\n')) {
    const [signs = ''] = /^(?:> ?)*/.exec(line) ?? [];
    const now = Math.min(8, signs.replaceAll(' ', '').length);
    for (; deep < now; deep += 1) out.push('<blockquote>');
    for (; deep > now; deep -= 1) out.push('</blockquote>');
    out.push(`<div style="white-space:pre-wrap">${safe(line.slice(signs.length)) || '<br>'}</div>`);
  }
  return out.join('') + '</blockquote>'.repeat(deep);
}

/** Loads what is in the messages that are on the screen, and keeps the last of them. */
export class Reader {
  readonly value = createValue<Readonly<Record<string, Reading>>>({});
  private readonly asked = new Set<string>();

  constructor(private readonly session: MailSession) {}

  of(id: string): Reading | undefined {
    return this.value.state()[id];
  }

  private put(id: string, change: Partial<Reading>): void {
    this.value.set((all) => {
      const before = all[id] ?? {
        body: null,
        paper: PLAIN,
        pictures: {},
        remote: false,
        trouble: null,
      };
      const { [id]: _, ...others } = all;
      return Object.fromEntries(
        [...Object.entries(others), [id, { ...before, ...change }]].slice(-MOST),
      );
    });
  }

  forget(ids: readonly string[]): void {
    for (const id of ids) this.asked.delete(id);
    this.value.set((all) =>
      Object.fromEntries(Object.entries(all).filter(([id]) => !ids.includes(id))),
    );
  }

  async load(message: Message): Promise<void> {
    const { id } = message;
    if (this.asked.has(id) && this.of(id)) return;
    this.asked.add(id);
    try {
      const body = await this.session.host.bodies.read(message);
      if (body === null) return this.put(id, { body: { text: message.excerpt, html: null } });
      const { html, text } = body;
      const paper = paperOf(html ?? plainPage(text));
      this.put(id, { body, paper, trouble: null });
      await this.inside(message);
      const junk = this.session.role(message) === 'junk';
      if (!junk && this.session.library.preferences.remote) await this.fetch(id);
    } catch (error) {
      this.asked.delete(id);
      this.put(id, { trouble: this.session.reason(error) });
    }
  }

  /** The pictures that came with the letter. */
  private async inside(message: Message): Promise<void> {
    const pictures: Record<string, string> = {};
    for (const file of message.attachments) {
      if (!file.type.startsWith('image/') || file.size > 12_000_000) continue;
      const url = await this.session.picture(message, file);
      if (url === null) continue;
      pictures[file.id] = url;
      if (file.inside !== null) pictures[`cid:${file.inside}`] = url;
    }
    if (Object.keys(pictures).length > 0) this.put(message.id, { pictures });
  }

  /** Loads what lies elsewhere. Only that which is shown: what counts readers never is. */
  async fetch(id: string): Promise<void> {
    const reading = this.of(id);
    if (!reading) return;
    this.put(id, { remote: true });
    const { protect } = this.session.library.preferences;
    await Promise.all(
      reading.paper.remote.map(async (url) => {
        const data = await this.session.host.picture(url, protect).catch(() => null);
        const now = this.of(id);
        if (data !== null && now) this.put(id, { pictures: { ...now.pictures, [url]: data } });
      }),
    );
  }
}

export const shownFiles = (message: Message): readonly Attachment[] => files(message);
