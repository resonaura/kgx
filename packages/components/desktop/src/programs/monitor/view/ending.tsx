/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { AlertDialog, Button, Input, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { MonitorSession } from '../session.js';
import { useNamed } from './words.js';

/** The question before processes end, in the window that asked for it. */
export function Ending({
  session,
  at,
}: {
  readonly session: MonitorSession;
  /** The process of this inspector; `null` in the main window. */
  readonly at: number | null;
}): React.ReactElement | null {
  const t = useTranslation();
  const { ending } = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );
  const named = useNamed();
  const [password, setPassword] = React.useState('');
  const asked = ending !== null && ending.at === at;
  React.useEffect(() => {
    if (!asked) setPassword('');
  }, [asked]);
  if (!asked) return null;
  const { pids, step, force, wrong } = ending;
  const close = (): void => session.show({ ending: null });
  const first = session.now.state()?.rows.find(({ pid }) => pid === pids[0]);
  const name = first && named(first).name;
  const title =
    pids.length === 1 && name !== undefined
      ? t('Are you sure you want to quit “{name}”?', { name })
      : t('Are you sure you want to quit {count} processes?', { count: pids.length });
  const working = step === 'working';
  const prove = (): void => {
    if (password === '') return;
    setPassword('');
    void session.end(force, password);
  };
  return (
    <AlertDialog
      open
      dismissible={!working}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={title}
      description={t(
        step === 'asking'
          ? 'It belongs to another user. Enter the password of an administrator to quit it.'
          : step === 'refused'
            ? 'You are not allowed to quit it.'
            : 'Work that is not saved may be lost.',
      )}
      actions={
        <Row justify="end">
          <Button disabled={working} onClick={close}>
            {t('Cancel')}
          </Button>
          {step === 'asking' && (
            <Button variant="primary" destructive disabled={password === ''} onClick={prove}>
              {t(force ? 'Force Quit' : 'Quit')}
            </Button>
          )}
          {(step === 'sure' || working) && (
            <>
              <Button destructive disabled={working} onClick={() => void session.end(true)}>
                {t('Force Quit')}
              </Button>
              <Button variant="primary" disabled={working} onClick={() => void session.end(false)}>
                {t('Quit')}
              </Button>
            </>
          )}
        </Row>
      }
    >
      {step === 'asking' && (
        <Stack gapPx={6}>
          <Input
            type="password"
            autoFocus
            fullWidth
            autoComplete="off"
            value={password}
            aria-label={t('Administrator Password')}
            placeholder={t('Administrator Password')}
            onChange={setPassword}
            onSubmit={prove}
          />
          {wrong === true && (
            <Text size={12} tone="critical">
              {t('The password is not right.')}
            </Text>
          )}
        </Stack>
      )}
    </AlertDialog>
  );
}
