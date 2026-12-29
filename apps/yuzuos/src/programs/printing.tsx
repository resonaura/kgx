/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import * as React from 'react';
import type { ProgramWindow } from '@kgx/desktop/programs';
import { FilterBook, PrintDesk, PrintSheet } from '@kgx/desktop/programs';
import type { YuzuHost } from '@kgx/yuzu-host';
import type { DesktopLook } from '@kgx/yuzu-host/program';
import { filtersFile, presetsFile } from '../apps/folders.js';
import { settingsFrom } from '../host/settings.js';
import { cupsPrinting } from '../services/printing/start.js';
import { openStore } from '../services/store.js';
import { appIdOf } from './names.js';

export interface Printing {
  readonly desk: PrintDesk;
  /** Goes around what a window shows: the sheet belongs to the window that asked for it. */
  readonly over: (window: ProgramWindow, what: React.ReactNode) => React.ReactElement;
}

/** The sheet for printing of a program, and the printers of the computer behind it. */
export function printingOf(
  host: YuzuHost,
  desktop: DesktopLook,
  report: (error: unknown) => void,
): Printing {
  const settings = settingsFrom(desktop, report);
  let count = 0;
  let front = 0;
  const desk = new PrintDesk(cupsPrinting(report), {
    store: openStore(presetsFile(process.env), report),
    filters: new FilterBook(openStore(filtersFile(process.env), report)),
    region: () => settings.state().wishes.timeLocale.region,
    window: () => front,
    save: async (name, pdf) => {
      const path = await host.dialogs.savePath({
        title: 'Save',
        defaultName: name,
        defaultDirectory: host.fs.places.documents,
      });
      if (path !== null) await host.fs.write(path, pdf);
      return path !== null;
    },
    show: async (name, pdf) => {
      const path = join(await mkdtemp(join(tmpdir(), 'yuzu-print-')), basename(name));
      await writeFile(path, pdf, { mode: 0o600 });
      return () => void host.registry.open(appIdOf('viewer'), [path]).catch(report);
    },
    center: () => void host.registry.open(appIdOf('print')).catch(report),
  });

  function Over({
    window,
    children,
  }: {
    readonly window: ProgramWindow;
    readonly children: React.ReactNode;
  }): React.ReactElement {
    const [id] = React.useState(() => (count += 1));
    const active = window.controls?.active !== false;
    React.useEffect(() => {
      if (active) front = id;
    }, [active, id]);
    return (
      <>
        {children}
        <PrintSheet desk={desk} window={id} />
      </>
    );
  }
  return { desk, over: (window, what) => <Over window={window}>{what}</Over> };
}
