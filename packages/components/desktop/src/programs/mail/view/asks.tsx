/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { AlertDialog, Button, DateField, Row, Stack, TimeField } from '@kgx/ui';
import { useTranslation } from '../../../locale/i18n.js';
import { useSystemTimeLocale } from '../../../locale/system.js';
import { Ask } from '../../ask.js';
import { dateOfWall, wallOfDate } from '../../calendar/session.js';
import type { Composer, ComposeLook } from '../composer.js';
import { tomorrow } from '../library/words.js';
import type { MailSession } from '../session.js';

/** The digits of a clock on the wall, and the moment that they mean here. */
const wallOf = (at: number): number => at - new Date(at).getTimezoneOffset() * 60_000;
const momentOf = (wall: number): number => {
  const day = new Date(wall);
  return new Date(
    day.getUTCFullYear(),
    day.getUTCMonth(),
    day.getUTCDate(),
    day.getUTCHours(),
    day.getUTCMinutes(),
  ).getTime();
};

/** Asks for a day and a time that is still to come. */
export function AskWhen({
  session,
  title,
  first,
  confirm,
  onDone,
  onClose,
}: {
  readonly session: MailSession;
  readonly title: string;
  readonly first?: number | null;
  readonly confirm: string;
  readonly onDone: (at: number) => void;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const [wall, setWall] = React.useState(() => wallOf(first ?? tomorrow(session.now())));
  const at = momentOf(wall);
  const day = new Date(wall);
  return (
    <Ask
      title={title}
      confirm={confirm}
      disabled={at <= session.now()}
      width={340}
      onConfirm={() => onDone(at)}
      onClose={onClose}
    >
      <Stack gapPx={10}>
        <DateField
          fullWidth
          aria-label={t('Date')}
          value={dateOfWall(wall)}
          onChange={(date) => {
            if (!date) return;
            const next = new Date(wallOfDate(date));
            setWall(next.setUTCHours(day.getUTCHours(), day.getUTCMinutes(), 0, 0));
          }}
        />
        <TimeField
          fullWidth
          aria-label={t('Time')}
          hourCycle={system.is24HourTime ? 24 : 12}
          value={{ hour: day.getUTCHours(), minute: day.getUTCMinutes() }}
          onChange={(time) =>
            time && setWall(new Date(wall).setUTCHours(time.hour, time.minute, 0, 0))
          }
        />
      </Stack>
    </Ask>
  );
}

/** What a letter asks before it goes, or before its window closes. */
export function ComposeAsk({
  session,
  composer,
  ask,
}: {
  readonly session: MailSession;
  readonly composer: Composer;
  readonly ask: ComposeLook['ask'];
}): React.ReactElement | null {
  const t = useTranslation();
  const close = (): void => composer.set({ ask: null });
  switch (ask) {
    case null:
      return null;
    case 'later':
      return (
        <AskWhen
          session={session}
          title={t('Send Later')}
          confirm="Schedule"
          onDone={(at) => void composer.send(at)}
          onClose={close}
        />
      );
    case 'subject':
      return (
        <Ask
          title={t('This message has no subject. Do you want to send it anyway?')}
          confirm="Send"
          onConfirm={() => void composer.send(null, ['subject'])}
          onClose={close}
        />
      );
    case 'files':
      return (
        <Ask
          title={t('Do you want to send this message without an attachment?')}
          description={t('The text speaks of an attachment, but there is none.')}
          confirm="Send"
          onConfirm={() => void composer.send(null, ['subject', 'files'])}
          onClose={close}
        />
      );
    case 'close':
      return (
        <AlertDialog
          open
          title={t('Save this message as a draft?')}
          description={t('You can save this message as a draft to finish it later.')}
          style={{ layout: { maxWidth: px(400) } }}
          onOpenChange={(open) => {
            if (!open) close();
          }}
          actions={
            <Row justify="end">
              <Button destructive onClick={() => composer.discard()}>
                {t('Don’t Save')}
              </Button>
              <Button onClick={close}>{t('Cancel')}</Button>
              <Button variant="primary" onClick={() => void composer.leave()}>
                {t('Save')}
              </Button>
            </Row>
          }
        />
      );
  }
}
