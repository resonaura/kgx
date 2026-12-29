/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { useTranslation } from '../locale/i18n.js';
import { usePort, useShell, useShellSelector } from '../view/context.js';
import { PasswordDialog } from './dialogs.js';
import { offerOf } from './wifi.js';

/** A connection that comes back within this time needs no word about it. */
export const OFFER_MS = 8000;

/** What the shell itself does about networks: asks for passwords, and tells of networks near by. */
export const WifiWatch = React.memo(function WifiWatch() {
  const shell = useShell();
  const t = useTranslation();
  const { wifi: port, notifications } = shell.ports;
  const wifi = usePort(port);
  const wishes = useShellSelector((state) => state.wishes.wifi);
  const offer = port.more ? offerOf(wifi, wishes) : null;
  const kind = offer?.kind;
  const current = React.useRef(offer);
  current.current = offer;
  React.useEffect(() => {
    if (kind === undefined) return undefined;
    // Once for each time that the computer is without a network, and not for each of its scans.
    const timer = setTimeout(() => {
      const now = current.current;
      if (!now) return;
      const openPanel = (): void => {
        const [screen] = shell.state().desktop.screens;
        if (screen) shell.set({ bar: { screen: screen.id, id: 'wifi' } });
      };
      if (now.kind === 'join') port.connect(now.network.id);
      else if (now.kind === 'ask' || !notifications.post) openPanel();
      else
        notifications.post({
          appId: 'settings',
          appName: t('Wi-Fi'),
          title: t('wifiNear'),
          body: now.networks
            .slice(0, 3)
            .map(({ name }) => name)
            .join(', '),
          open: openPanel,
        });
    }, OFFER_MS);
    return () => clearTimeout(timer);
  }, [kind, notifications, port, shell, t]);
  if (!port.more || !wifi.asking) return null;
  const { network, wrong } = wifi.asking;
  return <PasswordDialog key={network.name} network={network} wrong={wrong} more={port.more} />;
});
