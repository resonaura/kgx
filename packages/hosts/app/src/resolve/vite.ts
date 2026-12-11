/* SPDX-License-Identifier: Apache-2.0. */
import { defaultClientConditions, type Plugin } from 'vite';
import { platformConditions, type Target } from '../target.js';
import { resolvePlatformFile } from './files.js';

/**
 * Resolves platform files (`camera.web.ts`, …) in Vite and adds the target's package export
 * conditions (`kgx-web`) ahead of Vite's defaults. The target defaults to the browser.
 */
export function kgxPlatform(target: Target = { os: 'web', engine: 'web' }): Plugin {
  return {
    name: 'kgx-platform',
    enforce: 'pre',
    config() {
      return {
        resolve: { conditions: [...platformConditions(target), ...defaultClientConditions] },
      };
    },
    resolveId(source, importer) {
      if (!importer) return null;
      return resolvePlatformFile(source, importer, target) ?? null;
    },
  };
}
