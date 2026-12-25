/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { YuzuLogo } from '@kgx/shell';
import { AlertDialog, Button, Row } from '@kgx/ui';
import { useShell, useShellState } from './context.js';

const QUESTIONS = {
  restart: ['Restart the computer?', 'Programs that run will quit.', 'Restart'],
  'shut-down': ['Shut down the computer?', 'Programs that run will quit.', 'Shut Down'],
  'log-out': ['Log out?', 'Programs that run will quit.', 'Log Out'],
} as const;

/** Asks before the session ends, and tells what this is. */
export function Question() {
  const shell = useShell();
  const { asking } = useShellState();
  const close = (): void => shell.set({ asking: null });
  const question =
    asking === 'restart' || asking === 'shut-down' || asking === 'log-out' ? asking : null;
  const [title, description, action] = question ? QUESTIONS[question] : [undefined, undefined, ''];
  return (
    <AlertDialog
      open={asking !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={title ?? 'YuzuOS'}
      description={description ?? 'A desktop made with KazumiGX.'}
      actions={
        <Row justify="end">
          <Button onClick={close}>{question ? 'Cancel' : 'OK'}</Button>
          {question && (
            <Button variant="primary" onClick={() => shell.leaveSession(question, true)}>
              {action}
            </Button>
          )}
        </Row>
      }
    >
      {question ? null : <YuzuLogo size={64} />}
    </AlertDialog>
  );
}
