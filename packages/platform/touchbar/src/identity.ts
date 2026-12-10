/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 */

/**
 * App-specific Touch Bar names. `namespace` picks the private runtime directory
 * (`$XDG_RUNTIME_DIR/<namespace>-touchbar-<uid>`) that the app and the Linux compositor
 * companion share, so both processes must configure the same value before opening the bar.
 */
export interface TouchBarIdentity {
  readonly namespace: string;
  /** Model title until a scope mounts. */
  readonly title: string;
  /** Shown by the Linux companion panel while the app is inactive. */
  readonly inactiveLabel: string;
}

export const DEFAULT_TOUCH_BAR_IDENTITY: TouchBarIdentity = {
  namespace: 'kgx',
  title: 'KazumiGX',
  inactiveLabel: 'Switch to the app for its controls',
};

let identity = DEFAULT_TOUCH_BAR_IDENTITY;

export function touchBarIdentity(): TouchBarIdentity {
  return identity;
}

/** Overrides parts of the identity; pass `undefined` to restore the defaults. */
export function configureTouchBar(patch: Partial<TouchBarIdentity> | undefined): void {
  if (!patch) {
    identity = DEFAULT_TOUCH_BAR_IDENTITY;
    return;
  }
  const next = { ...identity, ...patch };
  // The namespace becomes a directory name: no separators, dots or uppercase.
  if (!/^[a-z][a-z0-9-]{0,31}$/.test(next.namespace)) {
    throw new Error(`Invalid Touch Bar namespace: ${next.namespace}`);
  }
  for (const key of ['title', 'inactiveLabel'] as const) {
    if (typeof next[key] !== 'string' || next[key].length > 64) {
      throw new Error(`Invalid Touch Bar ${key}.`);
    }
  }
  identity = next;
}
