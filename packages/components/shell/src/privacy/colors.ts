/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type ColorValue } from '@kgx/ir';

export type ShellPrivacyTone = 'green' | 'orange' | 'purple';

/** Maps macOS privacy semantic tones directly to our existing Mizu/KGX palette tokens. */
export function privacyToneColor(tone: ShellPrivacyTone): ColorValue {
  if (tone === 'green') return colorToken('hueGreen');
  if (tone === 'orange') return colorToken('hueOrange');
  return colorToken('hueViolet');
}

export function privacyToneForeground(): ColorValue {
  return colorToken('accentForeground');
}
