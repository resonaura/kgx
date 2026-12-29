/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { LogPort } from '../../core/log/types.js';
import {
  AboutPage,
  InfoApp,
  infoMenus,
  InfoSession,
  pageInfo,
  SYSTEM_VERSION,
  isSection,
  wordsOf,
} from '../../programs/sysinfo/index.js';
import type { SettingsPage } from '../../programs/settings.js';
import type { Guest, GuestHome } from '../guests.js';
import { createPageHost } from '../page.js';
import type { MockSystem } from '../system.js';
import { useProgramWindow, type Props } from '../window.js';
import { noStorage } from './disk.js';

const Info = React.memo(function Info({
  session,
  ...props
}: Props & { readonly session: InfoSession }) {
  return <InfoApp window={useProgramWindow(props)} session={session} />;
});
const APP = 'sysinfo';

export function sysinfoGuest(
  { dialogs, io, locale, shell, printing, storage = noStorage() }: GuestHome,
  logs: LogPort,
): Guest & { readonly page: SettingsPage } {
  let system: MockSystem | undefined;
  const port = pageInfo({
    version: SYSTEM_VERSION,
    storage,
    printing: printing.port,
    logs,
    system: () => system?.ports,
  });
  const session = new InfoSession(port, {
    copy: createPageHost().copy,
    save: async (name, text) => {
      const path = await dialogs.savePath({ defaultName: name, prompt: 'Save' });
      if (path) await io.write(path, new TextEncoder().encode(text));
    },
  });
  return {
    id: APP,
    draw: (props) => <Info {...props} session={session} />,
    menus: () => infoMenus(session, wordsOf(locale())),
    open: (links) => {
      for (const { kind, name } of links) {
        if (kind === 'page' && isSection(name)) session.go(name);
      }
    },
    start: (made) => {
      system = made;
      return () => undefined;
    },
    end: () => undefined,
    page: {
      id: 'About',
      label: 'About',
      icon: 'info',
      content: <AboutPage port={port} onReport={() => shell()?.open(APP)} />,
    },
  };
}
