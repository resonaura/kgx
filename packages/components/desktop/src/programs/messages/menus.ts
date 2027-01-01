/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BarMenu } from '@kgx/shell';
import type { MessagesSession } from './session.js';

/** Native macOS-style menu bar entries for Messages. */
export function messagesMenus(session: MessagesSession): readonly BarMenu[] {
  const { selectedChatId, conversations } = session.state.state();
  const active = conversations.find((c) => c.id === selectedChatId);
  return [
    {
      id: 'file',
      label: 'File',
      items: [
        { label: 'New Message', shortcut: '⌘N', onSelect: () => session.startCompose() },
        'separator',
        { label: 'Accounts & Services…', shortcut: '⌘,', onSelect: () => session.setAccountsOpen(true) },
      ],
    },
    {
      id: 'conversation',
      label: 'Conversation',
      items: [
        {
          label: active?.pinned ? 'Unpin' : 'Pin',
          disabled: !active,
          onSelect: () => active && session.togglePin(active.id),
        },
        {
          label: active?.muted ? 'Show Alerts' : 'Hide Alerts',
          disabled: !active,
          onSelect: () => active && session.toggleMute(active.id),
        },
        'separator',
        { label: 'Refresh', shortcut: '⌘R', onSelect: () => void session.refresh() },
      ],
    },
  ];
}
