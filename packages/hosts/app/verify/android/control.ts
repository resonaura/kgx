/* SPDX-License-Identifier: Apache-2.0. */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
const [root, op] = process.argv.slice(2);
if (!root || !op)
  throw new Error('Pass the native artifact directory and an operation (or state).');
const config: unknown = JSON.parse(await readFile(join(root, 'control.json'), 'utf8'));
if (!config || typeof config !== 'object') throw new Error('Missing native control configuration.');
const url: unknown = Reflect.get(config, 'url');
const token: unknown = Reflect.get(config, 'token');
if (typeof url !== 'string' || typeof token !== 'string')
  throw new Error('Invalid native control configuration.');
const response = await fetch(url + (op === 'state' ? '/state' : '/command'), {
  method: op === 'state' ? 'GET' : 'POST',
  headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  ...(op === 'state' ? {} : { body: JSON.stringify({ op }) }),
});
if (!response.ok) throw new Error(`Native control HTTP ${response.status}`);
console.log(JSON.stringify(await response.json(), null, 2));
