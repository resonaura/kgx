/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, px } from '@kgx/ir';
import { AlertDialog, Button, Input, Pressable, Row, Stack, Text } from '@kgx/ui';
import { Ask } from '../../ask.js';
import { COLORS, type CalendarList } from '../library/types.js';
import type { CalendarSession } from '../session.js';
import { CalendarAccountsDialog } from './accounts-dialog.js';
import { EventEditor } from './editor.js';
import { Swatch, useCalendar, useLook } from './parts.js';
import { useTranslation } from '../../../locale/i18n.js';
import { phraseWords } from '../../../locale/phrase.js';

const COLOR_NAMES = COLORS.map((color) => [color, color.replace('hue', '')] as const);

function ListEditor({
  session,
  list,
  onClose,
}: {
  readonly session: CalendarSession;
  readonly list: CalendarList | undefined;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  const [name, setName] = React.useState(list?.name ?? '');
  const [color, setColor] = React.useState(list?.color ?? COLORS[2]);
  const done = (): void => {
    if (name.trim() !== '') session.writeList(list?.id ?? null, name.trim(), color);
  };
  return (
    <Ask
      title={list ? t('Edit Calendar') : t('New Calendar')}
      confirm={list ? 'Save' : 'Create'}
      disabled={name.trim() === ''}
      onConfirm={done}
      onClose={onClose}
    >
      <Stack gapPx={12}>
        <Input
          autoFocus
          fullWidth
          aria-label={t('Name')}
          placeholder={t('Name')}
          value={name}
          onChange={setName}
          onSubmit={done}
        />
        <Row gapPx={10} role="radiogroup" ariaLabel={t('Colour')}>
          {COLOR_NAMES.map(([one, label]) => (
            <Pressable
              key={one}
              role="radio"
              ariaChecked={one === color}
              ariaLabel={label}
              onActivate={() => setColor(one)}
              style={{ layout: { width: px(24), height: px(24) }, corners: corners(7) }}
            >
              <Swatch color={one} on={one === color} size={24} />
            </Pressable>
          ))}
        </Row>
      </Stack>
    </Ask>
  );
}

/** Which times of an event that repeats are meant. */
function WhichTimes({
  removing,
  onChoose,
  onClose,
}: {
  readonly removing: boolean;
  readonly onChoose: (scope: 'this' | 'following' | 'all') => void;
  readonly onClose: () => void;
}) {
  const t = useTranslation();
  return (
    <AlertDialog
      open
      dismissible
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={removing ? t('Delete a repeating event') : t('Change a repeating event')}
      description={t('It comes more than once. Which times do you mean?')}
    >
      <Stack gapPx={8}>
        <Button fullWidth variant="primary" destructive={removing} onClick={() => onChoose('this')}>
          {t('Only This One')}
        </Button>
        <Button fullWidth onClick={() => onChoose('following')}>
          {t('This and All After It')}
        </Button>
        <Button fullWidth onClick={() => onChoose('all')}>
          {t('All of Them')}
        </Button>
        <Button fullWidth onClick={onClose}>
          {t('Cancel')}
        </Button>
      </Stack>
    </AlertDialog>
  );
}

/** What the program asks at the moment. */
export function CalendarDialogs({
  session,
  height,
}: {
  readonly session: CalendarSession;
  readonly height: number;
}) {
  const t = useTranslation();
  const { dialog, notice } = useLook(session);
  const { lists } = useCalendar(session);
  const close = (): void => session.set({ dialog: null });
  const list =
    dialog?.kind === 'list' || dialog?.kind === 'remove-list'
      ? lists.find(({ id }) => id === dialog.list)
      : undefined;
  switch (dialog?.kind) {
    case 'event':
      return (
        <EventEditor
          session={session}
          draft={dialog.draft}
          within={height}
          isNew={dialog.of === null}
          onDone={(draft) => session.write(draft, dialog.of)}
          onClose={close}
        />
      );
    case 'scope':
      return (
        <WhichTimes
          removing={dialog.draft === null}
          onChoose={(scope) =>
            dialog.draft
              ? session.write(dialog.draft, dialog.of, scope)
              : session.remove(dialog.of, scope)
          }
          onClose={close}
        />
      );
    case 'list':
      return <ListEditor session={session} list={list} onClose={close} />;
    case 'remove-list':
      return (
        <Ask
          destructive
          title={t('Delete “{name}”?', { name: list?.name ?? '' })}
          description={t('Its events go with it.')}
          confirm="Delete"
          onConfirm={() => session.removeList(dialog.list)}
          onClose={close}
        />
      );
    case 'accounts':
      return (
        <CalendarAccountsDialog
          session={session}
          initialProvider={dialog.initialProvider}
          initialTab={dialog.tab}
          within={height}
          onClose={close}
        />
      );
    default:
  }
  if (notice === null) return null;
  const dismiss = (): void => session.set({ notice: null });
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) dismiss();
      }}
      title={t('Calendar')}
      actions={
        <Row justify="end">
          <Button variant="primary" onClick={dismiss}>
            {t('OK')}
          </Button>
        </Row>
      }
    >
      <Text size={13}>{notice.map((said) => phraseWords(said, t)).join('\n')}</Text>
    </AlertDialog>
  );
}
