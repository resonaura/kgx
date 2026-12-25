/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it, vi } from 'vitest';
import type { StorePort } from '@kgx/desktop';
import { exchange, exchangeIn } from '../src/answers/money.js';
import { askAssistant, isSafe } from '../src/assistant.js';
import { openRates } from '../src/index.js';

const DAY = 86_400_000;
const { signal } = new AbortController();
const memory = (): StorePort => {
  let kept: string | null = null;
  return {
    load: () => kept,
    save: (text) => {
      kept = text;
    },
  };
};

describe('currencies', () => {
  it.each([
    ['100 usd to cad', { amount: 100, from: 'USD', to: 'CAD' }],
    ['$20 in euro', { amount: 20, from: 'USD', to: 'EUR' }],
    ['1 500,5 грн в доллары', { amount: 1500.5, from: 'UAH', to: 'USD' }],
  ])('reads %s', (text, asked) => expect(exchangeIn(text)).toEqual(asked));

  it('is nothing where one is no currency, or both are the same', () => {
    expect(exchangeIn('100 usd to usd')).toBeNull();
    expect(exchangeIn('192 cm to ft')).toBeNull();
    const rates = { at: 0, of: { USD: 1, EUR: 0.8, CAD: 1.6 } };
    expect(exchange({ amount: 10, from: 'EUR', to: 'CAD' }, rates)).toBe(20);
    expect(exchange({ amount: 10, from: 'EUR', to: 'XYZ' }, rates)).toBeNull();
  });

  it('fetches the rates once a day, and keeps the old ones without a network', async () => {
    let time = 10 * DAY;
    const store = memory();
    const fetch = vi.fn(async () => Response.json({ rates: { USD: 1, EUR: 0.8, BAD: 'x' } }));
    const open = () => openRates({ store, fetch, now: () => time });
    const rates = open();
    const [one] = await Promise.all([rates(signal), rates(signal)]);
    expect(one.of).toEqual({ USD: 1, EUR: 0.8 });
    expect((await open()(signal)).at).toBe(time);
    expect(fetch).toHaveBeenCalledOnce();
    time += 2 * DAY;
    fetch.mockRejectedValue(new Error('no network'));
    expect((await open()(signal)).at).toBe(10 * DAY);
    await expect(openRates({ store: memory(), fetch })(signal)).rejects.toThrow('no network');
  });
});

describe('the assistant', () => {
  const server = { address: 'https://ai.example/v1/', model: 'small', key: null };
  const question = { question: 'Why?', texts: [] };
  const stream = (...parts: readonly string[]) =>
    vi.fn<typeof globalThis.fetch>(async () => {
      const body = new ReadableStream<Uint8Array>({
        start: (to) => {
          for (const part of parts) to.enqueue(new TextEncoder().encode(part));
          to.close();
        },
      });
      return new Response(body);
    });
  const say = (content: string): string =>
    `data: ${JSON.stringify({ choices: [{ delta: { content } }] })}\n\n`;

  it('puts an answer together from pieces that are cut anywhere', async () => {
    const all = say('Because ') + say('of the rain. 🌧') + 'data: [DONE]\n\n';
    const parts = Array.from({ length: Math.ceil(all.length / 7) }, (_, at) =>
      all.slice(at * 7, at * 7 + 7),
    );
    const tell = vi.fn();
    const fetch = stream(...parts);
    expect(await askAssistant(server, question, tell, signal, fetch)).toBe(
      'Because of the rain. 🌧',
    );
    expect(tell.mock.calls[0]).toEqual(['Because ']);
    expect(fetch.mock.calls[0]?.[0]).toBe('https://ai.example/v1/chat/completions');
    expect(JSON.stringify(fetch.mock.calls[0]?.[1])).not.toContain('authorization');
  });

  it('says what the server says when it fails', async () => {
    const fetch = stream('data: {"error":{"message":"No such model."}}\n\n');
    await expect(askAssistant(server, question, vi.fn(), signal, fetch)).rejects.toThrow(
      'No such model.',
    );
  });

  it('sends nothing in the open but to this computer', async () => {
    expect(isSafe('http://localhost:11434/v1')).toBe(true);
    expect(isSafe('http://localhost.evil.example/v1')).toBe(false);
    const fetch = stream();
    const open = { ...server, address: 'http://ai.example/v1' };
    await expect(askAssistant(open, question, vi.fn(), signal, fetch)).rejects.toThrow('https');
    expect(fetch).not.toHaveBeenCalled();
  });
});
