/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { FileDialogsPort } from '../../core/dialogs.js';
import type { StorePort } from '../../core/ports.js';
import type { DesktopShell } from '../../core/shell.js';
import {
  PagePrinting,
  PrintApp,
  PrintDesk,
  printMenus,
  PrintSession,
} from '../../programs/print/index.js';
import type { VfsBytes } from '../dialogs.js';
import type { FilesOver, Guest, GuestHome } from '../guests.js';
import { FilterBook } from '../../programs/filters/index.js';
import { useProgramWindow, type Props } from '../window.js';

const APP = 'print';
const Print = React.memo(function Print({
  session,
  ...props
}: Props & { readonly session: PrintSession }) {
  return <PrintApp window={useProgramWindow(props)} session={session} />;
});

export function printGuest({ printing, dialogs, io, shell }: GuestHome): Guest & {
  readonly over: FilesOver;
} {
  const session = new PrintSession(printing, {
    open: async () => (await dialogs.openPaths({ multiple: true, prompt: 'Print' })) ?? [],
    read: io.read,
  });
  return {
    id: APP,
    draw: (props) => <Print {...props} session={session} />,
    menus: () => printMenus(session),
    open: (_, paths) => {
      if (paths.length > 0) session.attempt(() => session.printPaths(paths));
    },
    end: () => undefined,
    over: (paths, at, dropped) => {
      const desktop = shell()?.state().desktop;
      // Only what can be seen there takes something.
      const top =
        at &&
        desktop?.order.findLast((id) => {
          const window = desktop.windows[id];
          if (!window || window.minimized) return false;
          const { x, y, width, height } = window.rect;
          return at.x >= x && at.x < x + width && at.y >= y && at.y < y + height;
        });
      const mine = typeof top === 'number' && desktop?.windows[top]?.app === APP;
      return session.over(mine ? at : null, paths, dropped);
    },
  };
}

/** Gives the sheets to the browser, which has printers of its own. */
function printInBrowser(pdf: Uint8Array): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden';
  frame.src = url;
  frame.addEventListener('load', () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
  });
  document.body.append(frame);
  // The browser does not tell when its own window is done with the document.
  setTimeout(() => {
    frame.remove();
    URL.revokeObjectURL(url);
  }, 10 * 60_000);
}

/** Printing on a page: printers that are only shown, and the way to those of the browser. */
export function createPagePrinting(home: {
  readonly keep: ((name: string) => StorePort) | undefined;
  readonly dialogs: FileDialogsPort;
  readonly io: VfsBytes;
  readonly region: () => string;
  readonly shell: () => DesktopShell | null;
  readonly show: (name: string, pdf: Uint8Array) => Promise<void>;
}): PrintDesk {
  const { keep, dialogs, io, region, shell, show } = home;
  const presets = keep?.('print-presets');
  return new PrintDesk(new PagePrinting('yuzu', keep?.('printers')), {
    ...(presets ? { store: presets } : {}),
    filters: new FilterBook(keep?.('filters')),
    region,
    window: () => shell()?.state().desktop.focused ?? null,
    save: async (name, pdf) => {
      const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
      if (path) await io.write(path, pdf);
      return Boolean(path);
    },
    show: async (name, pdf) => {
      await show(name, pdf);
      return () => shell()?.open('viewer');
    },
    browser: printInBrowser,
    center: () => shell()?.open('print'),
  });
}
