/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';
import * as kgxHost from '@kgx/host';
import * as icons from '@kgx/icons';
import * as ir from '@kgx/ir';
import * as platform from '@kgx/platform-desktop';
import * as shell from '@kgx/shell';
import * as spaces from '@kgx/spaces';
import * as ui from '@kgx/ui';
import * as data from '@kgx/yuzu-data/client';
import * as yuzuHost from '@kgx/yuzu-host';
import * as program from '@kgx/yuzu-host/program';
import type { Program } from '@kgx/yuzu-host/program';
import * as monitor from '@kgx/yuzu-monitor/client';
import * as React from 'react';
import * as jsx from 'react/jsx-runtime';
import { SYSTEM } from '../apps/folders.js';
import type { SharedName } from './shared.js';

/** Those with native parts, which only a program that names them has to pay for. */
const HEAVY = {
  '@kgx/renderer-canvas/webgl': () => import('@kgx/renderer-canvas/webgl'),
  '@kgx/icons/node': () => import('@kgx/icons/node'),
  '@napi-rs/canvas': () => import('@napi-rs/canvas'),
} as const;

const MODULES: Readonly<Record<Exclude<SharedName, keyof typeof HEAVY>, unknown>> = {
  react: React,
  'react/jsx-runtime': jsx,
  '@kgx/host': kgxHost,
  '@kgx/icons': icons,
  '@kgx/ir': ir,
  '@kgx/platform-desktop': platform,
  '@kgx/shell': shell,
  '@kgx/spaces': spaces,
  '@kgx/ui': ui,
  '@kgx/yuzu-data/client': data,
  '@kgx/yuzu-host': yuzuHost,
  '@kgx/yuzu-host/program': program,
  '@kgx/yuzu-monitor/client': monitor,
};

const system = fileURLToPath(new URL('../..', import.meta.url));

const isProgram = (value: unknown): value is Program =>
  typeof value === 'object' &&
  value !== null &&
  'start' in value &&
  typeof value.start === 'function';

/**
 * Runs the built file of a bundle and gives its program. The file asks for modules by `require`,
 * and gets those of this process or the ones built into the runtime, and never others that happen
 * to lie around it on the disk.
 */
export async function loadProgram(file: string): Promise<Program> {
  // A host that was built into a bundle has no system around it.
  if (existsSync(join(system, 'share/yuzuos'))) process.env[SYSTEM] ??= system;
  const own = createRequire(file);
  const text = await readFile(file, 'utf8');
  const heavy = new Map<string, unknown>();
  for (const [name, load] of Object.entries(HEAVY)) {
    if (text.includes(`require("${name}")`)) heavy.set(name, await load());
  }
  const require = (name: string): unknown => {
    if (Object.hasOwn(MODULES, name)) return Reflect.get(MODULES, name);
    if (heavy.has(name)) return heavy.get(name);
    if (name.startsWith('node:')) return own(name);
    throw new Error(`${file} asks for "${name}", which no program gets from this system.`);
  };
  const module: { exports: { default?: unknown } } = { exports: {} };
  const run = compileFunction(text, ['exports', 'require', 'module'], {
    filename: file,
  });
  run(module.exports, require, module);
  const made = module.exports.default;
  if (!isProgram(made)) throw new Error(`${file} exports no program.`);
  return made;
}
