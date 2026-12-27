/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { discoverWidgetBundles } from '../src/node.js';

let root = '';

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'kgx-widgets-'));
});

afterEach(async () => {
  if (root) await rm(root, { recursive: true, force: true });
});

describe('discoverWidgetBundles', () => {
  it('discovers .app bundle and standalone widgets while rejecting traversal escapes and broken JSON', async () => {
    const appsDir = join(root, 'Applications');
    const widgetsDir = join(root, 'share/yuzu/widgets');

    // 1. Valid .app bundle widget under /Applications/Timer.app/Contents/Widgets/widgets.json
    const timerRoot = join(appsDir, 'Timer.app');
    await mkdir(join(timerRoot, 'Contents/Widgets'), { recursive: true });
    await writeFile(join(timerRoot, 'Contents/Widgets/timer.mjs'), 'export default {};\n');
    await writeFile(
      join(timerRoot, 'Contents/Widgets/widgets.json'),
      JSON.stringify({
        widgets: [
          {
            id: 'org.example.timer.countdown',
            appId: 'org.example.timer',
            appName: 'Timer',
            displayName: 'Countdown',
            description: 'Live countdown timer',
            supportedFamilies: ['small', 'medium'],
            entry: 'Contents/Widgets/timer.mjs',
            refreshPolicy: { intervalSeconds: 30, pushEnabled: true },
            intents: [{ id: 'toggle', title: 'Start / Pause' }],
            configurationSchema: {
              fields: [
                {
                  key: 'minutes',
                  label: 'Minutes',
                  type: 'number',
                  defaultValue: 25,
                  min: 1,
                  max: 120,
                },
              ],
            },
          },
        ],
      }),
    );

    // 2. Valid standalone widget pack under ~/.local/share/yuzu/widgets/stocks/widgets.json
    const stocksRoot = join(widgetsDir, 'stocks');
    await mkdir(stocksRoot, { recursive: true });
    await writeFile(
      join(stocksRoot, 'widgets.json'),
      JSON.stringify([
        {
          id: 'org.example.stocks.watchlist',
          appId: 'org.example.stocks',
          appName: 'Stocks',
          displayName: 'Watchlist',
          description: 'Market ticker',
          supportedFamilies: ['medium', 'large'],
          refreshPolicy: { intervalSeconds: 300 },
        },
      ]),
    );

    // 3. Symlink escape attempt inside a standalone widget pack -> must be rejected cleanly.
    const outsideFile = join(root, 'outside.mjs');
    await writeFile(outsideFile, 'export default {};\n');
    const escapeRoot = join(widgetsDir, 'escape');
    await mkdir(escapeRoot, { recursive: true });
    await symlink(outsideFile, join(escapeRoot, 'link.mjs'));
    await writeFile(
      join(escapeRoot, 'widgets.json'),
      JSON.stringify([
        {
          id: 'org.evil.escape',
          appId: 'org.evil',
          displayName: 'Escape',
          supportedFamilies: ['small'],
          entry: 'link.mjs',
        },
      ]),
    );

    // 4. Malformed JSON manifest -> must be reported in `broken`, never throw.
    const brokenRoot = join(widgetsDir, 'broken');
    await mkdir(brokenRoot, { recursive: true });
    await writeFile(join(brokenRoot, 'widgets.json'), '{ not valid json');

    const result = await discoverWidgetBundles({
      appFolders: [appsDir],
      widgetFolders: [widgetsDir],
    });

    expect(result.widgets.map((w) => w.id)).toEqual([
      'org.example.timer.countdown',
      'org.example.stocks.watchlist',
    ]);
    const timer = result.widgets[0]!;
    expect(timer.entryPath).toContain('Contents/Widgets/timer.mjs');
    expect(timer.intents?.[0]?.id).toBe('toggle');
    expect(timer.configurationSchema?.fields[0]?.type).toBe('number');

    expect(result.broken).toHaveLength(1);
    expect(result.broken[0]!.path).toContain('broken/widgets.json');
  });
});
