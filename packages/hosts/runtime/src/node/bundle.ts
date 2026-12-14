/* SPDX-License-Identifier: Apache-2.0. */
import { Console } from 'node:console';
import { readFileSync } from 'node:fs';
import { createContext, Script } from 'node:vm';
import type { BundleApi } from '../bundle/runtime.js';

function api(value: unknown): value is BundleApi {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'createRuntime') === 'function' &&
    typeof Reflect.get(value, 'createSession') === 'function' &&
    typeof Reflect.get(value, 'metadata') === 'object'
  );
}

/** Loads the locally built runtime artifact. Diagnostics go to stderr, never the byte channel. */
export function loadRuntimeBundle(path: string): BundleApi {
  const sandbox = {
    navigator: Object.freeze({ userAgent: navigator.userAgent, platform: navigator.platform }),
    console: new Console({ stdout: process.stderr, stderr: process.stderr }),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    queueMicrotask,
    performance,
    process: undefined,
    Buffer: undefined,
    require: undefined,
    WebAssembly: undefined,
    TextEncoder: undefined,
    TextDecoder: undefined,
    fetch: undefined,
    URL: undefined,
  };
  new Script(readFileSync(path, 'utf8'), { filename: path }).runInContext(createContext(sandbox), {
    timeout: 5000,
  });
  const bundle: unknown = Reflect.get(sandbox, 'KazumiGXRuntime');
  if (!api(bundle)) throw new Error('Runtime bundle API did not load');
  return bundle;
}
