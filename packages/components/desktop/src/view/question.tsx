/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets } from '@kgx/ir';
import { AlertDialog, Box, Button, Row } from '@kgx/ui';
import { ClipboardHistoryPicker } from '../clipboard/picker.js';
import { AboutComputer } from '../system/about/index.js';
import { ForceQuitApplications } from '../system/force-quit.js';
import { usePortSelector, useShell, useShellSelector } from './context.js';
import { useTranslation } from '../locale/i18n.js';

const QUESTIONS = {
  restart: ['Restart the computer?', 'Programs that run will quit.', 'Restart'],
  'shut-down': ['Shut down the computer?', 'Programs that run will quit.', 'Shut Down'],
  'log-out': ['Log out?', 'Programs that run will quit.', 'Log Out'],
  'restart-shell': ['Restart the shell?', 'Programs that run will quit.', 'Restart'],
} as const;

/** The whole screen, so that what is asked stands in the middle of it. */
const Whole = ({ children }: { readonly children: React.ReactNode }): React.ReactElement => (
  <Box style={{ layout: { position: 'absolute', inset: insets(0), zIndex: 8000 } }}>{children}</Box>
);

/** Asks before the session ends, and presents About This Computer and Force Quit windows. */
export const Question = React.memo(function Question() {
  const t = useTranslation();
  const shell = useShell();
  const asking = useShellSelector((state) => state.asking);
  if (asking === null) return null;
  const close = (): void => shell.set({ asking: null });
  if (asking === 'about') return <AboutComputer onClose={close} />;
  if (asking === 'force-quit') return <ForceQuitApplications onClose={close} />;
  if (asking === 'clipboard') return <ClipboardHistoryPicker onClose={close} />;
  const question = asking in QUESTIONS ? (asking as keyof typeof QUESTIONS) : null;
  if (!question) return null;
  const [title, description, action] = QUESTIONS[question];
  return (
    <Whole>
      <AlertDialog
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
        title={t(title)}
        description={t(description)}
        actions={
          <Row justify="end">
            <Button onClick={close}>{t('Cancel')}</Button>
            <Button variant="primary" onClick={() => shell.leaveSession(question, true)}>
              {t(action)}
            </Button>
          </Row>
        }
      />
    </Whole>
  );
});

/** What there is to say or to decide about a program: whether it may start, or be removed. */
export const AppQuestions = React.memo(function AppQuestions() {
  const t = useTranslation();
  const { apps } = useShell().ports;
  const question = usePortSelector(apps, (state) => state.question);
  if (question === undefined) return null;
  const answer = (yes: boolean): void => apps.answer?.(yes);
  return (
    <Whole>
      <AlertDialog
        open
        onOpenChange={(open) => {
          if (!open) answer(false);
        }}
        title={question.title}
        description={question.text}
        actions={
          <Row justify="end">
            <Button onClick={() => answer(false)}>{question.action ? t('Cancel') : t('OK')}</Button>
            {question.action && (
              <Button variant="primary" onClick={() => answer(true)}>
                {question.action}
              </Button>
            )}
          </Row>
        }
      />
    </Whole>
  );
});
