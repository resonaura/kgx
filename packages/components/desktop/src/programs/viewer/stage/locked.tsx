/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px, SolidMaterial } from '@kgx/ir';
import { Button, Input, KgxIcon, Row, Stack, Text } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import type { ViewerSession } from '../session.js';

/** Stands for a document that wants its password first. */
export function LockedStage({
  session,
  wrong,
}: {
  readonly session: ViewerSession;
  readonly wrong: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const [password, setPassword] = React.useState('');
  const open = (): void => {
    if (password !== '') void session.unlock(password);
  };
  return (
    <Stack justify="center" align="center" gapPx={12} style={{ layout: { flexGrow: 1 } }}>
      <KgxIcon name="lock" size={40} color={colorToken('textSecondary')} />
      <Text size={14} weight={600}>
        {t('This document is protected with a password.')}
      </Text>
      <Row align="center" gapPx={8}>
        <Input
          type="password"
          autoFocus
          aria-label={t('Password')}
          placeholder={t('Password')}
          value={password}
          onChange={setPassword}
          onSubmit={open}
          style={{
            layout: { width: px(220) },
            material: new SolidMaterial(colorToken('controlFill')),
          }}
        />
        <Button variant="primary" disabled={password === ''} onClick={open}>
          {t('Open')}
        </Button>
      </Row>
      <Text size={12} tone="critical">
        {wrong ? t('That is not the password.') : ' '}
      </Text>
    </Stack>
  );
}
