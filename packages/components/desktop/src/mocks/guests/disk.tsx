/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { StoragePort, StorageState } from '../../core/storage.js';
import { createValue } from '../../core/value.js';
import { DiskApp, diskMenus, DiskSession, StorageUses } from '../../programs/disk/index.js';
import type { SettingsPage } from '../../programs/settings.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import { useProgramWindow, type Props } from '../window.js';

const Disk = React.memo(function Disk({
  session,
  ...props
}: Props & { readonly session: DiskSession }) {
  return <DiskApp window={useProgramWindow(props)} session={session} />;
});

/** For a page that brings no disks: there are none, and nothing can be done. */
export function noStorage(): StoragePort {
  const { state, subscribe } = createValue<StorageState>({ disks: [], reading: false });
  const none = (): Promise<never> => Promise.reject(new Error('This disk is not there any more.'));
  return {
    state,
    subscribe,
    refresh: () => Promise.resolve(),
    mount: none,
    unmount: none,
    eject: none,
    check: none,
  };
}

export function diskGuest({ dialogs, shell, storage = noStorage() }: GuestHome): Guest & {
  readonly page: SettingsPage;
} {
  const page = createPageHost();
  const session = new DiskSession(storage, {
    dialogs,
    copy: page.copy,
    show: (path) => shell()?.openWith('files', [path]),
  });
  return {
    id: 'disk',
    draw: (props) => <Disk {...props} session={session} />,
    menus: () => diskMenus(session),
    open: (_, files) => {
      for (const path of files) void session.tryImage(path);
    },
    end: () => session.stop(),
    page: {
      id: 'Storage',
      label: 'Storage',
      icon: 'folder',
      content: <StorageUses storage={storage} />,
    },
  };
}
