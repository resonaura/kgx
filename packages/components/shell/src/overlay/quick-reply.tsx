/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { Button, Input, Row, Stack } from '@kgx/ui';
import type { NotificationAction } from './notifications.js';

export function NotificationActionsRow({
  id,
  actions,
  quickReply,
  replyOpen,
  onReplyOpenChange,
  onAction,
  onReply,
}: {
  readonly id: string;
  readonly actions: readonly NotificationAction[];
  readonly quickReply?: { readonly placeholder?: string; readonly submitLabel?: string };
  readonly replyOpen: boolean;
  readonly onReplyOpenChange: (open: boolean) => void;
  readonly onAction: (id: string, action: string) => void;
  readonly onReply?: (id: string, text: string) => void;
}): React.ReactElement | null {
  const [draft, setDraft] = React.useState('');
  if (actions.length === 0 && !(quickReply && onReply)) return null;
  const submit = (): void => {
    const clean = draft.trim();
    if (!clean || !onReply) return;
    setDraft('');
    onReplyOpenChange(false);
    onReply(id, clean);
  };
  return (
    <Stack gapPx={6} style={{ layout: { padding: insets(2, 12, 10, 12) } }}>
      {replyOpen && quickReply && onReply && (
        <Row gapPx={6} align="center" style={{ layout: { width: pct(100) } }}>
          <Input
            autoFocus
            fullWidth
            aria-label={quickReply.placeholder ?? 'Reply…'}
            placeholder={quickReply.placeholder ?? 'Reply…'}
            value={draft}
            onChange={setDraft}
            onSubmit={submit}
            style={{ layout: { flexGrow: 1, minWidth: px(0) } }}
          />
          <Button size="sm" variant="primary" disabled={draft.trim().length === 0} onClick={submit}>
            {quickReply.submitLabel ?? 'Send'}
          </Button>
        </Row>
      )}
      <Row gapPx={6} justify="end">
        {quickReply && onReply && !replyOpen && (
          <Button size="sm" onClick={() => onReplyOpenChange(true)}>
            Reply
          </Button>
        )}
        {actions.map((action) => (
          <Button key={action.id} size="sm" onClick={() => onAction(id, action.id)}>
            {action.label}
          </Button>
        ))}
      </Row>
    </Stack>
  );
}
