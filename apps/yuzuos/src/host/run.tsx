/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AppHost } from '@kgx/app';
import { Themed, type SettingsPort } from '@kgx/desktop';
import { colorToken, insets, SolidMaterial } from '@kgx/ir';
import { useWindowSize, type KgxWindow, type OpenWindowOptions } from '@kgx/react';
import { KGX_CONTENT_HOST } from '@kgx/renderer-native';
import { mizu } from '@kgx/theme-mizu';
import { Box, KgxUiProvider } from '@kgx/ui';
import type { FsService, YuzuHost } from '@kgx/yuzu-host';
import type { ShellLink } from '@kgx/yuzu-host/node';
import type { RunningProgram } from '@kgx/yuzu-host/program';
import type { Bundle } from '@kgx/yuzu-registry/node';
import { loadProgram } from './load.js';
import { settingsFrom } from './settings.js';

export type HostWindow = Pick<KgxWindow, 'render' | 'focus' | 'close' | 'onClose'>;

export interface RunOptions {
  readonly bundle: Bundle;
  readonly files: readonly string[];
  readonly link: ShellLink;
  readonly fs: FsService;
  readonly openWindow: (options: OpenWindowOptions) => HostWindow;
  /** The services that do not come from the shell: the window, the clipboard, dialogs. It is asked
   * once there is a window. */
  readonly base: () => AppHost;
  readonly report: (message: string) => void;
}

/** The program in the colours that the person has chosen for the whole desktop. */
function Frame({
  program,
  settings,
}: {
  readonly program: RunningProgram;
  readonly settings: SettingsPort;
}) {
  const { wishes } = React.useSyncExternalStore(settings.subscribe, settings.state, settings.state);
  const { width, height } = useWindowSize();
  return (
    <KgxUiProvider
      contentHost={KGX_CONTENT_HOST}
      design={mizu}
      mode={wishes.dark ? 'dark' : 'light'}
    >
      <Themed wishes={wishes}>
        <Box
          style={{
            layout: { position: 'absolute', inset: insets(0), overflow: 'hidden' },
            material: new SolidMaterial(colorToken('surface')),
            typography: { color: colorToken('textPrimary') },
          }}
        >
          {program.render({ width, height })}
        </Box>
      </Themed>
    </KgxUiProvider>
  );
}

/** Runs the program of a bundle in a window. Settles when the window is closed and all is saved. */
export async function runBundle(options: RunOptions): Promise<void> {
  const { bundle, files, link, fs, openWindow, base, report } = options;
  const { manifest } = bundle;
  if (link.app !== manifest.id)
    throw new Error(`The shell started this process for ${link.app}, not for ${manifest.id}.`);
  // The program is read before there is a window, so one that is broken shows no empty one.
  const program = await loadProgram(bundle.main);
  const { title: _, maxWidth, maxHeight, ...size } = manifest.window;
  const window = openWindow({
    title: manifest.name,
    appId: manifest.id,
    ...size,
    resizable: maxWidth === undefined && maxHeight === undefined,
  });
  const closed = new Promise<void>((resolve) => void window.onClose(resolve));
  try {
    const host: YuzuHost = {
      ...base(),
      appId: manifest.id,
      fs,
      ...link.services,
    };
    const { desktop } = link;
    const running = await program.start({ host, desktop, files });
    link.onOpen((more) => {
      window.focus();
      running.open?.(more);
    });
    const { search } = running;
    if (search) link.onSearch(async (query) => JSON.parse(JSON.stringify(await search(query))));
    link.onQuit(() => window.close());
    window.render(<Frame program={running} settings={settingsFrom(desktop, report)} />);
    await closed;
    await running.end?.();
  } catch (error) {
    window.close();
    throw error;
  }
}
