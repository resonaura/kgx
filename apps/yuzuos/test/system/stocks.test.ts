/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { firstStocks, openStocks } from '@kgx/desktop/programs';
import { openStore } from '../../src/services/store.js';
import { stocksFile, stocksKey, stocksSource } from '../../src/services/stocks.js';

afterEach(() => vi.unstubAllGlobals());

const home = async () => {
  const folder = await mkdtemp(join(tmpdir(), 'stocks-'));
  return { HOME: folder, XDG_STATE_HOME: folder };
};

describe('the widget of Stocks', () => {
  it('reads what the program wrote, and the key when it is there', async () => {
    const env = await home();
    const report = vi.fn();
    let key: string | null = null;
    const source = stocksSource(env, report, { read: async () => key });
    expect(source.store.state()).toEqual(firstStocks());
    const library = openStocks(openStore(stocksFile(env), report));
    library.set((state) => ({
      ...state,
      lists: [{ id: 'own', name: 'Mine', symbols: ['TSLA'] }],
    }));
    await library.flush();
    source.again?.();
    expect(source.store.state().lists[0]?.symbols).toEqual(['TSLA']);
    const initialSource = source.live.source;
    expect(initialSource.simulated).toBe(false);
    key = 'mine';
    source.again?.();
    await vi.waitFor(() => expect(source.live.source).not.toBe(initialSource));
    expect(source.live.source.simulated).toBe(false);
    expect(report).not.toHaveBeenCalled();
  });

  it('shows the first list where the file cannot be read', async () => {
    const env = await home();
    const report = vi.fn();
    await openStocks(openStore(stocksFile(env), report)).flush();
    await writeFile(stocksFile(env), 'nonsense').catch(() => undefined);
    expect(stocksSource(env, report, { read: async () => null }).store.state()).toEqual(
      firstStocks(),
    );
  });
});

describe('the key', () => {
  it('is in the keyring, and leaves it', async () => {
    const ring = new Map<string, string>();
    const key = stocksKey(async (service, account) => ({
      getPassword: async () => ring.get(`${service} ${account}`) ?? null,
      setPassword: async (password) => void ring.set(`${service} ${account}`, password),
      deleteCredential: async () => ring.delete(`${service} ${account}`),
    }));
    await expect(key.read()).resolves.toBeNull();
    await key.keep(null);
    await key.keep('mine');
    await expect(key.read()).resolves.toBe('mine');
    await key.keep(null);
    expect(ring.size).toBe(0);
  });
});
