/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { YuzuLogo } from '@kgx/shell';
import { AlertDialog, Button, Row } from '@kgx/ui';
import { usePortSelector, useShell, useShellSelector } from './context.js';

const QUESTIONS = {
  restart: ['Restart the computer?', 'Programs that run will quit.', 'Restart'],
  'shut-down': ['Shut down the computer?', 'Programs that run will quit.', 'Shut Down'],
  'log-out': ['Log out?', 'Programs that run will quit.', 'Log Out'],
  'restart-shell': ['Restart the shell?', 'Programs that run will quit.', 'Restart'],
} as const;

/** Asks before the session ends, and tells what this is. */
export const Question = React.memo(function Question() {
  const shell = useShell();
  const asking = useShellSelector((state) => state.asking);
  const close = (): void => shell.set({ asking: null });
  const question =
    asking !== null && asking in QUESTIONS ? (asking as keyof typeof QUESTIONS) : null;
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
});

/** What there is to say or to decide about a program: whether it may start, or be removed. */
export const AppQuestions = React.memo(function AppQuestions() {
  const { apps } = useShell().ports;
  const question = usePortSelector(apps, (state) => state.question);
  const answer = (yes: boolean): void => apps.answer?.(yes);
  return (
    <AlertDialog
      open={question !== undefined}
      onOpenChange={(open) => {
        if (!open) answer(false);
      }}
      title={question?.title ?? ''}
      description={question?.text ?? ''}
      actions={
        <Row justify="end">
          <Button onClick={() => answer(false)}>{question?.action ? 'Cancel' : 'OK'}</Button>
          {question?.action && (
            <Button variant="primary" onClick={() => answer(true)}>
              {question.action}
            </Button>
          )}
        </Row>
      }
    />
  );
});
