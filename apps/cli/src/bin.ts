#!/usr/bin/env node
/* SPDX-License-Identifier: Apache-2.0. */
import { readFileSync } from 'node:fs';
import { run } from './command.js';

try {
  process.exitCode = await run(process.argv.slice(2), {
    cwd: process.cwd(),
    userAgent: process.env.npm_config_user_agent,
    input: (path) => readFileSync(path === '-' ? 0 : path, 'utf8'),
    output: (text) => process.stdout.write(text),
    diagnostics: (text) => process.stderr.write(text),
  });
} catch (error) {
  process.stderr.write(`kgx: ${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
