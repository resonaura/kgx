/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { chmod, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import type { LogEntry } from '@kgx/desktop/programs';
import { journalEntry, kernelEntry, Lines } from '../../src/services/logs/journal.js';
import { followLines } from '../../src/services/logs/port.js';
import { crashes, listReports, readReportOf } from '../../src/services/logs/reports.js';

const made: string[] = [];
const folder = async (): Promise<string> => {
  const path = await mkdtemp(join(tmpdir(), 'yuzu-logs-'));
  made.push(path);
  return path;
};
const PATH = process.env['PATH'];
afterEach(async () => {
  process.env['PATH'] = PATH;
  for (const path of made.splice(0)) await rm(path, { recursive: true });
});

const LINE = JSON.stringify({
  __REALTIME_TIMESTAMP: '1798578570797123',
  PRIORITY: '4',
  _COMM: 'NetworkManager',
  _PID: '812',
  _EXE: '/usr/bin/NetworkManager',
  _SYSTEMD_UNIT: 'NetworkManager.service',
  SYSLOG_IDENTIFIER: 'nm',
  _HOSTNAME: 'yuzu',
  MESSAGE: [104, 101, 121],
});

test('a line of the journal becomes a message', () => {
  expect(journalEntry(LINE)).toEqual({
    time: 1798578570797.123,
    level: 'error',
    process: 'NetworkManager',
    pid: 812,
    library: 'NetworkManager',
    subsystem: 'NetworkManager.service',
    category: 'nm',
    message: 'hey',
    more: { Host: 'yuzu' },
  });
  expect(journalEntry('{"half')).toBeNull();
  expect(journalEntry('{}')).toBeNull();
});

test('a line of the kernel becomes a message', () => {
  expect(
    kernelEntry('kern  :warn  : 2026-12-29T10:00:00,123456+00:00 usb 1-1: device not accepting'),
  ).toEqual({
    time: Date.parse('2026-12-29T10:00:00.123Z'),
    level: 'error',
    process: 'kernel',
    subsystem: 'kernel',
    category: 'usb 1-1',
    message: 'device not accepting',
  });
  expect(kernelEntry('nonsense')).toBeNull();
});

test('lines are put together from parts', () => {
  const lines = new Lines();
  expect(lines.push('a\nb')).toEqual(['a']);
  expect(lines.push('c\n\nd\n')).toEqual(['bc', 'd']);
});

test('dumps of programs are read from their list', () => {
  const list = [{ time: 1798578570797123, pid: 7, sig: 11, exe: '/usr/bin/foo', size: 5 }, 'x'];
  expect(crashes(JSON.stringify(list))).toMatchObject([
    { id: 'core:7:1798578570797', kind: 'crash', process: 'foo', bytes: 5 },
  ]);
  expect(crashes('')).toEqual([]);
});

/** A computer whose programs are small scripts. */
async function computer(scripts: Readonly<Record<string, string>>): Promise<void> {
  const bin = await folder();
  for (const [name, text] of Object.entries(scripts)) {
    await writeFile(join(bin, name), `#!/bin/sh\n${text}\n`);
    await chmod(join(bin, name), 0o755);
  }
  process.env['PATH'] = `${bin}:/bin:/usr/bin`;
}

test('reports are gathered, and what may not be read is left out', async () => {
  const logs = await folder();
  await mkdir(join(logs, 'journal'));
  await writeFile(join(logs, 'journal', 'system.log'), 'no');
  await writeFile(join(logs, 'boot.log'), 'first\nsecond\n');
  await writeFile(join(logs, 'old.log.gz'), 'packed');
  await writeFile(join(logs, 'secret.log'), 'mine');
  await chmod(join(logs, 'secret.log'), 0);
  await computer({
    coredumpctl: `case "$1" in list) echo '[{"time":1798578570797123,"pid":7,"exe":"/bin/foo"}]';; *) echo "$@";; esac`,
    journalctl: 'exit 1',
  });
  const found = await listReports({ logs, dumps: [join(logs, 'none')] });
  expect(found.map(({ kind, name }) => [kind, name])).toEqual([
    ['crash', 'foo-2026-12-29T210930'],
    ['log', 'boot.log'],
    ['system', 'system.log'],
  ]);
  const [crash, log] = found;
  if (!crash || !log) throw new Error('There is none.');
  expect(await readReportOf(log)).toBe('first\nsecond\n');
  expect(await readReportOf(crash)).toContain('info 7 --no-pager --since=@1798578569');
});

test('the journal is followed until it is stopped, and says who may not read all of it', async () => {
  await computer({
    journalctl: `echo 'Hint: You are currently not seeing messages from other users and the system.' >&2
echo '${LINE}'
exec sleep 20`,
  });
  const got: LogEntry[] = [];
  const troubles: unknown[] = [];
  const source = { command: 'journalctl', args: [], read: journalEntry };
  await new Promise<void>((resolve) => {
    const done = (): void => {
      if (got.length === 0 || troubles.length === 0) return;
      stop();
      resolve();
    };
    const stop = followLines([{ ...source, command: 'not-there' }, source], {
      entries: (entries) => {
        got.push(...entries);
        done();
      },
      trouble: (trouble) => {
        troubles.push(trouble);
        done();
      },
    });
  });
  expect(got).toHaveLength(1);
  expect(troubles).toMatchObject([{ text: expect.stringContaining('Only your own messages') }]);
});
