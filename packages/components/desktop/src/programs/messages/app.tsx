/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { pct } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, Row } from '@kgx/ui';
import { useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { MessagesAccountsModal } from './accounts-modal.js';
import type { MessagesSession } from './session.js';
import { MESSAGES_SIDEBAR_WIDTH, MessagesSidebar } from './sidebar.js';
import { MessagesThread } from './thread.js';

function handleKeys(session: MessagesSession, event: HostKeyEvent): boolean {
  if (event.key === 'Escape') {
    const st = session.state.state();
    if (st.accountsOpen) {
      session.setAccountsOpen(false);
      return true;
    }
    return false;
  }
  if (!(event.metaKey || event.ctrlKey) || event.altKey) return false;
  const key = event.key.toLowerCase();
  if (key === 'n') session.startCompose();
  else if (key === ',') session.setAccountsOpen(true);
  else if (key === 'r') void session.refresh();
  else return false;
  return true;
}

/**
 * YuzuOS Messages: native iMessage + SMS + Matrix + extensible messaging transports
 * in a Liquid Glass two-column layout.
 */
export function MessagesApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: MessagesSession;
}): React.ReactElement {
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  useBackdrop(window, MESSAGES_SIDEBAR_WIDTH);
  const windowActive = window.controls?.active ?? true;
  React.useEffect(() => {
    session.setActive(windowActive);
  }, [session, windowActive]);
  React.useEffect(() => {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    const onVis = (): void => session.setActive(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [session]);

  return (
    <Box
      dataKind="messages"
      onKeyDown={(event) => {
        if (handleKeys(session, event)) event.preventDefault();
      }}
      style={{ layout: { position: 'relative', width: pct(100), height: pct(100) } }}
    >
      <Row gapPx={0} align="stretch" style={{ layout: { width: pct(100), height: pct(100) } }}>
        <MessagesSidebar window={window} session={session} state={state} />
        <MessagesThread session={session} state={state} />
      </Row>
      <MessagesAccountsModal session={session} state={state} />
    </Box>
  );
}
