/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { PrivacyPort } from '../../privacy/ports.js';
import { CURATED_RECIPES } from './catalog-data.js';
import type {
  CompatPrefixRecord,
  CompatProvider,
  CompatRuntimeInventory,
  CompatRuntimeKind,
  ExeInspection,
} from './types.js';

/**
 * Browser Testbench `MockCompatProvider` simulating `yuzu-compatd` (umu-launcher, GE-Proton,
 * Wine-Adobe 2026, PE icon extraction, and interactive TCC first-run folder consent prompts).
 * Used strictly in Browser Testbench mode — real Linux ALWAYS connects to live `yuzu-compatd`.
 */
export function createMockCompatProvider(
  options: {
    readonly privacy?: Pick<PrivacyPort, 'request'>;
  } = {},
): CompatProvider {
  let inventory: CompatRuntimeInventory = {
    compatRoot: '~/.local/share/yuzu-compat',
    umuLauncher: '~/.local/share/yuzu-compat/runtimes/umu-launcher/umu-run',
    steamRuntimeSniper: '~/.local/share/yuzu-compat/runtimes/SteamLinuxRuntime_sniper',
    geProton: '~/.local/share/yuzu-compat/runtimes/GE-Proton9-25',
    protonfixesPresent: true,
    wineAdobe2026: '~/.local/share/yuzu-compat/runtimes/wine-adobe-2026/bin/wine',
    wineStaging: '/usr/bin/wine',
    bwrapAvailable: true,
    kvmRdpAvailable: true,
  };

  const prefixes: CompatPrefixRecord[] = [
    {
      id: 'com.imageline.FLStudio',
      appName: 'FL Studio 24',
      prefixPath: '~/.local/share/yuzu-compat/prefixes/fl-studio',
      runtime: 'wine-staging',
      recipeId: 'fl-studio',
      exePath: '~/Downloads/flstudio_win64_24.exe',
      bundlePath: '~/Applications/FL Studio 24.app',
      createdAt: Date.now() - 86_400_000,
    },
  ];

  const matchRecipe = (fileName: string) => {
    const lower = fileName.toLowerCase();
    if (lower.includes('photoshop') || lower.includes('adobe') || lower.includes('creative')) {
      return CURATED_RECIPES.find((r) => r.id === 'adobe-creative-cloud') ?? null;
    }
    if (lower.includes('affinity')) {
      return CURATED_RECIPES.find((r) => r.id === 'affinity-suite') ?? null;
    }
    if (lower.includes('ableton')) {
      return CURATED_RECIPES.find((r) => r.id === 'ableton-live-12') ?? null;
    }
    if (lower.includes('flstudio') || lower.includes('fl64')) {
      return CURATED_RECIPES.find((r) => r.id === 'fl-studio') ?? null;
    }
    if (lower.includes('battle.net')) {
      return CURATED_RECIPES.find((r) => r.id === 'heroic-launchers') ?? null;
    }
    return null;
  };

  return {
    mode: 'mock-testbench',
    inventory: async () => inventory,
    recipes: async () => CURATED_RECIPES,
    prefixes: async () => [...prefixes],
    ensureRuntime: async (runtime: CompatRuntimeKind) => {
      await new Promise((r) => setTimeout(r, 220));
      if (runtime === 'ge-proton') {
        inventory = { ...inventory, geProton: '~/.local/share/yuzu-compat/runtimes/GE-Proton9-25' };
      }
      return inventory;
    },
    inspectExe: async (rawPath: string): Promise<ExeInspection> => {
      const fileName = rawPath.split('/').at(-1) ?? rawPath;
      const isMsi = fileName.toLowerCase().endsWith('.msi');
      const matched = matchRecipe(fileName);
      return {
        path: rawPath,
        fileName,
        sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        isMsi,
        matchedRecipe: matched,
        recommendedRuntime: matched?.modes[0]?.runtime ?? (isMsi ? 'wine-staging' : 'ge-proton'),
        extractedIconPath: null,
        requiredVerbs: matched?.modes[0]?.verbs ?? ['vcrun2022', 'dxvk', 'vkd3d'],
      };
    },
    launchExe: async ({ path, recipeId, modeId }) => {
      const fileName = path.split('/').at(-1) ?? 'WindowsApp.exe';
      const recipe =
        (recipeId ? CURATED_RECIPES.find((r) => r.id === recipeId) : matchRecipe(fileName)) ?? null;
      const mode =
        recipe?.modes.find((m) => m.id === modeId) ??
        recipe?.modes.find((m) => m.recommended) ??
        recipe?.modes[0];
      const appName = recipe?.name ?? fileName.replace(/\.(exe|msi)$/i, '');
      const clientId =
        recipe?.appId ?? `compat.yuzuos.${appName.toLowerCase().replace(/\W+/g, '-')}`;

      // Trigger real interactive TCC first-run prompt in Browser Testbench before mapping Linux folders!
      if (options.privacy) {
        await options.privacy.request({
          service: 'files:documents',
          client: clientId,
          clientType: 'wine_prefix',
          appName,
          usageDescription: `Allow Windows app “${appName}” to open and save Linux files in your Documents folder.`,
        });
      }

      const record: CompatPrefixRecord = {
        id: clientId,
        appName,
        prefixPath: `~/.local/share/yuzu-compat/prefixes/${recipe?.id ?? appName.toLowerCase().replace(/\W+/g, '-')}`,
        runtime: mode?.runtime ?? 'ge-proton',
        recipeId: recipe?.id ?? null,
        exePath: path,
        bundlePath: `~/Applications/${appName}.app`,
        createdAt: Date.now(),
      };
      const existingIdx = prefixes.findIndex((p) => p.id === record.id);
      if (existingIdx >= 0) prefixes[existingIdx] = record;
      else prefixes.unshift(record);

      return {
        ok: true,
        prefix: record,
        pid: 41024,
        commandSummary:
          mode?.runtime === 'seamless-kvm'
            ? `xfreerdp3 /app:program:${fileName} /dynamic-resolution`
            : mode?.runtime === 'wine-adobe-2026'
              ? `WINE_ADOBE_MSXML3_FIX=1 wine-adobe-2026 "${path}"`
              : `GAMEID=${recipe?.umuId ?? 'umu-default'} umu-run "${path}"`,
        message: `Prepared isolated prefix, extracted PE icon, registered ~/Applications/${appName}.app, and launched “${appName}”.`,
      };
    },
    pickLocalInstaller: async () => '~/Downloads/Adobe_Photoshop_2026_Setup.exe',
  };
}
