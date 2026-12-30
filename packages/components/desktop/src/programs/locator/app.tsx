/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { BARE } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { EntityDetailPopover } from './detail.js';
import { LocatorMap } from './map.js';
import { LocatorModals, type LocatorModalKind } from './modals.js';
import { LocatorSession } from './session.js';
import { LOCATOR_SIDEBAR_WIDTH, LocatorSidebar } from './sidebar.js';
import type { LocatorTab } from './types.js';

const TAB_ORDER: readonly LocatorTab[] = ['people', 'devices', 'items', 'me'];

export function LocatorApp({
  window,
  session: externalSession,
}: {
  readonly window: ProgramWindow;
  readonly session?: LocatorSession;
}): React.ReactElement {
  const [fallback] = React.useState(() => (externalSession ? undefined : new LocatorSession()));
  const session = externalSession ?? fallback;
  React.useEffect(() => () => fallback?.dispose(), [fallback]);
  if (!session) return <Box />;

  const state = React.useSyncExternalStore(session.subscribe, session.state, session.state);
  const [modal, setModal] = React.useState<LocatorModalKind>('none');
  const ground = useWindowKeys(window);
  const selected = session.selectedEntity();

  return (
    <Box
      boxRef={ground}
      dataKind="locator-app"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && /^[1-4]$/.test(e.key)) {
          e.preventDefault();
          const targetTab = TAB_ORDER[Number(e.key) - 1];
          if (targetTab) session.setTab(targetTab);
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'r') {
          e.preventDefault();
          void session.refresh();
        } else if (e.key === 'Escape') {
          if (modal !== 'none') setModal('none');
          else if (state.selectedId) session.select(null);
        }
      }}
      style={{
        ...BARE,
        layout: {
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
          padding: insets(0),
        },
      }}
    >
      {/* Full-bleed interactive dark map underneath the floating Liquid Glass sidebar */}
      <LocatorMap session={session} state={state} sidebarInsetPx={LOCATOR_SIDEBAR_WIDTH + 10} />

      {/* Floating Liquid Glass left sidebar */}
      <LocatorSidebar
        window={window}
        session={session}
        state={state}
        onOpenAdd={() => setModal('add')}
        onOpenProviders={() => setModal('providers')}
        onOpenNotifications={() => setModal('notifications')}
        onOpenHelpFriend={() => setModal('help-friend')}
      />

      {/* Floating dark-glass Entity Detail Popover over the map */}
      {selected && <EntityDetailPopover entity={selected} session={session} state={state} />}

      {/* Interactive Add / Provider / Notification / Help a Friend modals */}
      <LocatorModals
        active={modal}
        onClose={() => setModal('none')}
        onOpenProviders={() => setModal('providers')}
        session={session}
        state={state}
      />
    </Box>
  );
}
