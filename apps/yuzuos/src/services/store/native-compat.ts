/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import type {
  CompatPrefixRecord,
  CompatProvider,
  CompatRuntimeInventory,
  CompatRuntimeKind,
  CuratedRecipe,
  ExeInspection,
  ExeLaunchResult,
} from '@kgx/desktop/programs';
import type { Env } from '@kgx/yuzu-registry/node';
import { systemFolder } from '../../apps/folders.js';
import { createUnixRpcClient, yuzuRuntimeSocket, type UnixRpcClient } from '../continuity/ipc.js';
import { createStoreIconCompositor } from './icon-pipeline.js';

export function createCompatdRpcClient(
  env: Env = process.env,
  report: (message: string) => void = () => undefined,
): UnixRpcClient {
  const bin =
    systemFolder(env, 'dist/daemons/yuzu-compatd') ??
    join(process.cwd(), 'dist/daemons/yuzu-compatd');
  const socketPath = yuzuRuntimeSocket(
    'compatd.sock',
    'YUZU_COMPATD_SOCKET',
    env as NodeJS.ProcessEnv,
  );
  return createUnixRpcClient({
    socketPath,
    binaryPath: bin,
    defaultTimeoutMs: 120_000,
    report,
  });
}

/**
 * Real Linux `CompatProvider` bound directly to live `yuzu-compatd` (`compatd.sock`)
 * with automatic PE icon compositing via `@kgx/icons`. Zero mock fallbacks on Linux.
 */
export function createNativeCompatProvider(options: {
  readonly env?: Env;
  readonly rpc?: UnixRpcClient;
  readonly pickLocalInstaller?: () => Promise<string | null>;
  readonly report: (message: string) => void;
}): CompatProvider & { readonly dispose: () => void } {
  const env = options.env ?? process.env;
  const rpc = options.rpc ?? createCompatdRpcClient(env, options.report);
  const compositor = createStoreIconCompositor(env, options.report);

  return {
    mode: 'linux-daemon',
    inventory: () => rpc.call<CompatRuntimeInventory>('compat.inventory'),
    recipes: async () => {
      const res = await rpc.call<{ readonly recipes: readonly CuratedRecipe[] }>('compat.recipes');
      return res.recipes;
    },
    prefixes: async () => {
      const res = await rpc.call<{ readonly prefixes: readonly CompatPrefixRecord[] }>(
        'compat.prefixes',
      );
      return res.prefixes;
    },
    ensureRuntime: (runtime: CompatRuntimeKind) =>
      rpc.call<CompatRuntimeInventory>('compat.runtime.ensure', { runtime }, 300_000),
    inspectExe: async (path: string) => {
      const res = await rpc.call<ExeInspection>('compat.exe.inspect', { path });
      if (res.extractedIconPath) {
        await compositor.composite(res.extractedIconPath).catch(() => null);
      }
      return res;
    },
    launchExe: async (params) => {
      const res = await rpc.call<ExeLaunchResult>('compat.exe.launch', {
        path: params.path,
        ...(params.recipeId ? { recipeId: params.recipeId } : {}),
        ...(params.modeId ? { modeId: params.modeId } : {}),
      });
      // Composite extracted PE icon into the projected ~/Applications/<Name>.app bundle!
      if (res.prefix.iconPath && res.prefix.bundlePath) {
        await compositor
          .composite(res.prefix.iconPath, {
            writeTo: join(res.prefix.bundlePath, 'Contents/Resources/icon.png'),
          })
          .catch(() => null);
      }
      return res;
    },
    ...(options.pickLocalInstaller ? { pickLocalInstaller: options.pickLocalInstaller } : {}),
    dispose: () => {
      void compositor.dispose().catch(() => undefined);
    },
  };
}
