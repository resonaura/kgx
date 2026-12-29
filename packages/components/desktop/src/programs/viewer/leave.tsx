/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { AlertDialog, Button, Row } from '@kgx/ui';
import type { ViewerSession } from './session.js';
import { useTranslation } from '../../locale/i18n.js';

/** Asks what becomes of changes that are not saved. */
export function LeaveDialog({
  session,
  name,
}: {
  readonly session: ViewerSession;
  readonly name: string;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) void session.leave('stay');
      }}
      title={t('Do you want to keep the changes in “{name}”?', { name })}
      description={t('They are lost if you do not save them.')}
      actions={
        <Row justify="end" gapPx={8}>
          <Button onClick={() => void session.leave('drop')}>{t('Don’t Save')}</Button>
          <Button onClick={() => void session.leave('stay')}>{t('Cancel')}</Button>
          <Button variant="primary" onClick={() => void session.leave('save')}>
            {t('Save')}
          </Button>
        </Row>
      }
    />
  );
}
