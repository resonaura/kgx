#!/usr/bin/env node
/* SPDX-License-Identifier: GPL-3.0-or-later. */
import { readFileSync } from 'node:fs';
import { run } from './command.js';

try {
  process.exitCode = await run(process.argv.slice(2), {
    input: (path) => readFileSync(path === '-' ? 0 : path, 'utf8'),
    output: (text) => process.stdout.write(text),
    diagnostics: (text) => process.stderr.write(text),
  });
} catch (error) {
  process.stderr.write(`kazumigx: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
