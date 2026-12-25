/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  createValue,
  readSettings,
  SETTINGS,
  type SettingsChange,
  type SettingsPort,
} from '@kgx/desktop';
import type { Plain } from '@kgx/yuzu-host';
import type { DesktopLook } from '@kgx/yuzu-host/program';

/** Settings are values of JSON; what is `undefined` in a change is not sent. */
export const plainOf = (value: SettingsChange | ReturnType<SettingsPort['state']>): Plain => {
  const copy: Plain = JSON.parse(JSON.stringify(value));
  return copy;
};

/** The settings of the desktop in a program, each of them checked. */
export function settingsFrom(
  desktop: DesktopLook,
  report: (message: string) => void,
): SettingsPort {
  const value = createValue(readSettings(desktop.state(), SETTINGS));
  desktop.subscribe(() => value.set((before) => readSettings(desktop.state(), before)));
  return {
    state: value.state,
    subscribe: value.subscribe,
    change: (change) => {
      desktop
        .change(plainOf(change))
        .catch((error: unknown) => report(`The shell does not take the setting: ${String(error)}`));
    },
  };
}
