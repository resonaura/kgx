/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct } from '@kgx/ir';
import { Box } from '@kgx/ui';
import { BARE } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { EntityDetailPopover } from './detail.js';
import { LocatorMap } from './map/view.js';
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
  const windowActive = window.controls?.active;
  React.useEffect(() => {
    if (!session) return;
    if (windowActive !== undefined) {
      session.setWindowVisible(windowActive);
      return;
    }
    if (
      typeof document === 'undefined' ||
      typeof document.addEventListener !== 'function' ||
      typeof document.removeEventListener !== 'function'
    ) {
      return;
    }
    const sync = (): void => session.setWindowVisible(document.visibilityState !== 'hidden');
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => document.removeEventListener('visibilitychange', sync);
  }, [session, windowActive]);
  if (!session) return <Box />;

  const state = React.useSyncExternalStore(session.subscribe, session.state, session.state);
  const [modal, setModal] = React.useState<LocatorModalKind>('none');
  const ground = useWindowKeys(window);
  const selected = session.selectedEntity();
  const [inspected, setInspected] = React.useState<string | null>(null);
  const inspecting = selected !== null && inspected === selected.id;
  // Keep the last inspected entity mounted briefly so the detail popover animates out cleanly.
  const [shownEntity, setShownEntity] = React.useState(selected);
  React.useEffect(() => {
    if (inspecting && selected) {
      setShownEntity(selected);
      return;
    }
    if (!shownEntity) return;
    const timer = setTimeout(() => setShownEntity(null), 190);
    return () => clearTimeout(timer);
  }, [inspecting, selected, shownEntity]);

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
          void session.manualRefresh();
        } else if (e.key === 'Escape') {
          if (modal !== 'none') setModal('none');
          else if (inspecting) setInspected(null);
          else if (state.selectedId) session.select(null);
        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd') {
          e.preventDefault();
          session.toggleMap3d();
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
      <LocatorMap session={session} state={state} sidebarInsetPx={LOCATOR_SIDEBAR_WIDTH} />

      <LocatorSidebar
        window={window}
        session={session}
        state={state}
        onInspect={() => setInspected(inspecting ? null : state.selectedId)}
        onOpenAdd={() => setModal('add')}
        onOpenProviders={() => setModal('providers')}
        onOpenNotifications={() => setModal('notifications')}
      />

      {shownEntity && (
        <EntityDetailPopover
          entity={shownEntity}
          open={inspecting}
          session={session}
          state={state}
          onClose={() => setInspected(null)}
        />
      )}

      <LocatorModals
        active={modal}
        onClose={() => setModal('none')}
        session={session}
        state={state}
      />
    </Box>
  );
}
