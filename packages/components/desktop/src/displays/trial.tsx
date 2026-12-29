/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { Button, Modal, Text } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';

/** Long enough for a display to change over and for the person to read the question. */
const SECONDS = 15;

/**
 * Asks whether a new resolution is to stay. A display may show nothing with it, so no answer means
 * no, and so does leaving the page.
 */
export function ResolutionTrial({
  keep,
  back,
}: {
  readonly keep: () => void;
  readonly back: () => void;
}) {
  const t = useTranslation();
  const [left, count] = React.useState(SECONDS);
  const latest = React.useRef(back);
  latest.current = back;
  const open = React.useRef(true);
  const answer = (then: () => void): void => {
    if (!open.current) return;
    open.current = false;
    then();
  };
  React.useEffect(() => {
    open.current = true;
    const until = Date.now() + SECONDS * 1000;
    const timer = setInterval(() => {
      const rest = Math.ceil((until - Date.now()) / 1000);
      if (rest > 0) count(rest);
      else answer(latest.current);
    }, 1000);
    return () => {
      clearInterval(timer);
      answer(latest.current);
    };
  }, []);
  return (
    <Modal
      open
      title={t('displayKeep')}
      onOpenChange={(shown) => {
        if (!shown) answer(back);
      }}
      footer={
        <>
          <Button onClick={() => answer(back)}>{t('displayRevert')}</Button>
          <Button variant="primary" onClick={() => answer(keep)}>
            {t('displayKeepIt')}
          </Button>
        </>
      }
    >
      <Text>{t('displayKeepHint', { seconds: left })}</Text>
    </Modal>
  );
}
