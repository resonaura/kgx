/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { DesktopShell } from '../core/shell.js';
import { localZone } from './zones.js';
export function useAutomaticZone(shell: DesktopShell) {
  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      const system = shell.state().wishes.timeLocale;
      if (!system.autoTimeZone) return;
      const timeZone = localZone();
      if (timeZone !== system.timeZone) shell.wish({ timeLocale: { ...system, timeZone } });
    };
    sync();
    window.addEventListener('focus', sync);
    return () => window.removeEventListener('focus', sync);
  }, [shell]);
}
