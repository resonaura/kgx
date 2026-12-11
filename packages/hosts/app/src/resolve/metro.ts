/* SPDX-License-Identifier: Apache-2.0. */
import { platformConditions } from '../target.js';

/** The part of a Metro config this helper changes, so the package needs no Metro types. */
export interface MetroConfigLike {
  readonly resolver?: {
    readonly unstable_conditionsByPlatform?: Readonly<Record<string, readonly string[]>>;
  };
}

const METRO_PLATFORMS = ['ios', 'android', 'web'] as const;

/**
 * Adds KazumiGX's package export conditions (`kgx-ios`, `kgx-android`, `kgx-web`) to a Metro
 * config. Metro already resolves the `.ios`, `.android` and `.web` file suffixes itself.
 */
export function withKgxPlatform<Config extends MetroConfigLike>(config: Config): Config {
  const existing = config.resolver?.unstable_conditionsByPlatform ?? {};
  const byPlatform: Record<string, readonly string[]> = { ...existing };
  for (const os of METRO_PLATFORMS) {
    const ours = platformConditions({ os, engine: 'mobile' });
    byPlatform[os] = [...ours, ...(existing[os] ?? []).filter((name) => !ours.includes(name))];
  }
  return {
    ...config,
    resolver: { ...config.resolver, unstable_conditionsByPlatform: byPlatform },
  };
}
