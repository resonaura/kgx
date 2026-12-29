/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { AlertDialog, Button, Input, Row, Section, Stack, Text } from '@kgx/ui';
import { useLocalize, useTranslation } from '../../../locale/i18n.js';
import { Ask } from '../../ask.js';
import { Tool } from '../../tools.js';
import { SIGNS } from '../icons.js';
import { OWN } from '../library/types.js';
import type { Listing } from '../market/types.js';
import { TWELVE_PLACE } from '../market/twelve.js';
import type { StocksSession } from '../session.js';
import { useLook, useStocks } from './parts.js';

function ListDialog({
  session,
  id,
  add,
  onClose,
}: {
  readonly session: StocksSession;
  readonly id: string | null;
  readonly add: Listing | undefined;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { lists } = session.library;
  const own = lists.find((one) => one.id === id);
  const [name, setName] = React.useState(() => (own ? localize(own.name) : ''));
  const wanted = name.trim();
  const taken = lists.some((one) => one.id !== id && localize(one.name) === wanted);
  const done = (): void => {
    if (wanted === '' || taken) return;
    const list = session.keepList(id, wanted);
    if (add) session.add(add, list);
    onClose();
  };
  return (
    <Ask
      title={t(own ? 'Edit Watchlist Name' : 'New Watchlist')}
      description={t(
        taken
          ? 'Watchlist with same name already exists. Please try a different name.'
          : 'Enter a name for this watchlist.',
      )}
      confirm="Save"
      disabled={wanted === '' || taken}
      onConfirm={done}
      onClose={onClose}
    >
      <Input
        autoFocus
        fullWidth
        aria-label={t('Name')}
        value={name}
        onChange={setName}
        onSubmit={done}
      />
    </Ask>
  );
}

function ListsDialog({
  session,
  onClose,
}: {
  readonly session: StocksSession;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const { lists } = useStocks(session);
  return (
    <AlertDialog
      open
      dismissible
      title={t('Manage Watchlists')}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      actions={
        <Row justify="between">
          <Button onClick={() => session.set({ dialog: { kind: 'list', list: null } })}>
            {t('New Watchlist…')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </Row>
      }
    >
      <Section>
        {lists.map(({ id, name, symbols }, at) => {
          const shown = localize(name);
          return (
            <Row
              key={id}
              gapPx={4}
              align="center"
              style={{ layout: { padding: insets(3, 0), minHeight: px(34) } }}
            >
              <Text
                size={13}
                weight={600}
                style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
              >
                {shown}
              </Text>
              <Text size={12} tone="muted">
                {String(symbols.length)}
              </Text>
              <Tool
                label={`${t('Move Up')}: ${shown}`}
                icon={SIGNS.up}
                action={at > 0 ? () => session.moveList(id, -1) : undefined}
              />
              <Tool
                label={`${t('Move Down')}: ${shown}`}
                icon={SIGNS.down}
                action={at < lists.length - 1 ? () => session.moveList(id, 1) : undefined}
              />
              <Tool
                label={`${t('Rename')}: ${shown}`}
                icon="pencil"
                action={() => session.set({ dialog: { kind: 'list', list: id } })}
              />
              <Tool
                label={`${t('Delete Watchlist')}: ${shown}`}
                icon={SIGNS.bin}
                action={
                  id === OWN
                    ? undefined
                    : () => session.set({ dialog: { kind: 'remove-list', list: id } })
                }
              />
            </Row>
          );
        })}
      </Section>
    </AlertDialog>
  );
}

function PricesDialog({
  session,
  onClose,
}: {
  readonly session: StocksSession;
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const { real } = useLook(session);
  const [key, setKey] = React.useState('');
  const done = (): void => {
    if (key.trim() === '') return;
    void session.useKey(key.trim());
    onClose();
  };
  return (
    <Ask
      title={t('Prices')}
      description={t(
        real
          ? 'Prices come from Twelve Data with your own key.'
          : 'Coins and currencies are real. Exchanges give the prices of shares to nobody without a key, so those are made up until you add yours to Twelve Data.',
      )}
      confirm="Save"
      disabled={key.trim() === ''}
      onConfirm={done}
      onClose={onClose}
    >
      <Stack gapPx={12}>
        <Input
          autoFocus
          fullWidth
          type="password"
          aria-label={t('Key')}
          placeholder={t(real ? 'Unchanged' : 'Key')}
          value={key}
          onChange={setKey}
          onSubmit={done}
        />
        <Text size={12} tone="muted">
          {t(
            'The free plan allows 8 requests a minute and 800 a day, so prices are asked for every few minutes. It has no market capitalisation, earnings or news.',
          )}
        </Text>
        <Row gapPx={8} wrap>
          <Button size="sm" onClick={() => session.host.openLink(TWELVE_PLACE)}>
            {t('Get a Key…')}
          </Button>
          {real && (
            <Button
              size="sm"
              onClick={() => {
                void session.useKey(null);
                onClose();
              }}
            >
              {t('Use Simulated Prices')}
            </Button>
          )}
        </Row>
      </Stack>
    </Ask>
  );
}

export function StocksDialogs({
  session,
}: {
  readonly session: StocksSession;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const { dialog } = useLook(session);
  const close = (): void => session.set({ dialog: null });
  if (!dialog) return null;
  switch (dialog.kind) {
    case 'list':
      return (
        <ListDialog
          key={dialog.list}
          session={session}
          id={dialog.list}
          add={dialog.add}
          onClose={close}
        />
      );
    case 'lists':
      return <ListsDialog session={session} onClose={close} />;
    case 'settings':
      return <PricesDialog session={session} onClose={close} />;
    case 'remove-list': {
      const list = session.library.lists.find(({ id }) => id === dialog.list);
      return (
        <Ask
          destructive
          title={t('Are you sure you want to delete this watchlist?')}
          description={list ? localize(list.name) : ''}
          confirm="Delete"
          onConfirm={() => {
            session.removeList(dialog.list);
            close();
          }}
          onClose={close}
        />
      );
    }
  }
}
