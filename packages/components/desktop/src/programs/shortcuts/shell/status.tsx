/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { BarStatus } from '@kgx/shell';
import { KgxIcon, type MenuEntry } from '@kgx/ui';
import type { ShortcutsPort, ShortcutsState } from '../../../core/shortcuts.js';
import { useTranslation } from '../../../locale/i18n.js';
import { GLYPHS } from '../glyphs.js';
import { NOTHING } from '../library/types.js';
import { serveShortcuts } from './serve.js';
import { useShell } from '../../../view/context.js';

const NONE: ShortcutsState = { library: NOTHING, running: new Map() };
const quiet = (): (() => void) => () => undefined;
const none = (): ShortcutsState => NONE;

const useShortcuts = (port: ShortcutsPort | undefined): ShortcutsState =>
  React.useSyncExternalStore(port?.subscribe ?? quiet, port?.state ?? none, port?.state ?? none);

/** The shortcuts of the menu bar: there while the person has put one there, or while one runs. */
export function useShortcutsStatus(): BarStatus | false {
  const { shortcuts: port } = useShell().ports;
  const t = useTranslation();
  const { library, running } = useShortcuts(port);
  return React.useMemo(() => {
    const pinned = library.shortcuts.filter(({ menuBar }) => menuBar);
    const busy = library.shortcuts.filter(({ id }) => running.has(id));
    if (!port || pinned.length + busy.length === 0) return false;
    const stops = busy.map(({ id, name }): MenuEntry => ({
      label: `${t('Stop')}: ${name}`,
      icon: <KgxIcon icon={GLYPHS.stop} size={15} />,
      onSelect: () => port.stop(id),
    }));
    return {
      id: 'shortcuts',
      label: t('Shortcuts'),
      symbol: <KgxIcon icon={GLYPHS[busy.length > 0 ? 'stop' : 'spark']} size={17} />,
      items: [
        ...stops,
        ...(stops.length > 0 && pinned.length > 0 ? ['separator' as const] : []),
        ...pinned.map(({ id, name, glyph }): MenuEntry => ({
          label: name,
          icon: <KgxIcon icon={GLYPHS[glyph]} size={15} />,
          disabled: running.has(id),
          onSelect: () => port.run(id),
        })),
        'separator',
        { label: t('Open Shortcuts'), onSelect: () => port.open() },
      ],
    };
  }, [library, port, running, t]);
}

/** Listens for the keys of shortcuts, and for what runs them by itself. It draws nothing. */
export function ShortcutsService(): null {
  const shell = useShell();
  const { shortcuts: port } = shell.ports;
  React.useEffect(() => (port ? serveShortcuts(shell, port) : undefined), [shell, port]);
  return null;
}
