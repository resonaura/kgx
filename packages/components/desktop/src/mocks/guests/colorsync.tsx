/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { ColorApp, colorMenus, ColorSession, pageColors } from '../../programs/colorsync/index.js';
import { FilterBook, filterFile } from '../../programs/filters/index.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import { useProgramWindow, type Props } from '../window.js';

const Colors = React.memo(function Colors({
  session,
  ...props
}: Props & { readonly session: ColorSession }) {
  return <ColorApp window={useProgramWindow(props)} session={session} />;
});
const PROFILES = [{ name: 'Color Profiles', extensions: ['icc', 'icm'] }];
const DOCUMENTS = [
  { name: 'Documents', extensions: ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tiff'] },
];

export function colorsyncGuest({ dialogs, io, keep, printing }: GuestHome): Guest {
  const choose = async (filters: typeof PROFILES) => {
    const [path] = (await dialogs.openPaths({ filters })) ?? [];
    return path === undefined
      ? null
      : { name: path.slice(path.lastIndexOf('/') + 1), bytes: await io.read(path) };
  };
  const session = new ColorSession(
    pageColors(keep('colors'), printing.port),
    // The same book that the sheet for printing and Viewer look into.
    printing.host.filters ?? new FilterBook(keep('filters')),
    {
      copy: createPageHost().copy,
      choose: () => choose(PROFILES),
      save: async (name, bytes) => {
        const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
        if (path) await io.write(path, bytes);
      },
      filter: async (filter) => {
        const file = await choose(DOCUMENTS);
        return file && filterFile(file.name, file.bytes, filter);
      },
    },
  );
  const take = async (path: string): Promise<void> => {
    const id = await session.port.add(
      path.slice(path.lastIndexOf('/') + 1).replace(/\.[^.]+$/, ''),
      await io.read(path),
    );
    session.set({ tab: 'profiles' });
    session.select(id);
  };
  return {
    id: 'colorsync',
    draw: (props) => <Colors {...props} session={session} />,
    menus: () => colorMenus(session),
    open: (_, files) => {
      for (const path of files) session.attempt(() => take(path));
    },
    end: () => undefined,
  };
}
