/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, px } from '@kgx/ir';
import { ActionMenu, Box, Button, Row, ScrollView, Text, Toggle } from '@kgx/ui';
import {
  localizeMenu,
  useLocalize,
  useTranslation,
  type Message,
} from '../../../../locale/i18n.js';
import { formatSystemDate, useSystemTimeLocale } from '../../../../locale/system.js';
import { KeyRecorderPill } from '../../../../shortcuts/recorder-pill.js';
import type { Shortcut } from '../../library/types.js';
import { folderMenu } from '../../menus.js';
import type { ShortcutsSession } from '../../session.js';
import { Card, Face, useLibrary } from '../parts.js';

function Switch({
  label,
  about,
  on,
  action,
}: {
  readonly label: Message;
  readonly about: Message;
  readonly on: boolean;
  readonly action: (on: boolean) => void;
}): React.ReactElement {
  const t = useTranslation();
  return (
    <Row align="center" justify="between" gapPx={10}>
      <Box
        style={{
          layout: { display: 'flex', direction: 'column', gap: px(1), flexGrow: 1, width: px(0) },
        }}
      >
        <Text size={13} weight={500}>
          {t(label)}
        </Text>
        <Text size={11} tone="muted">
          {t(about)}
        </Text>
      </Box>
      <Toggle aria-label={t(label)} isOn={on} onChange={action} />
    </Row>
  );
}

/** Where a shortcut is at hand, and by which keys. */
export function Details({
  session,
  shortcut,
}: {
  readonly session: ShortcutsSession;
  readonly shortcut: Shortcut;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const system = useSystemTimeLocale();
  const { folders } = useLibrary(session);
  const [recording, setRecording] = React.useState(false);
  const [filing, setFiling] = React.useState(false);
  const { id, name, glyph, hue, menuBar, quickAction, share, keys, created, edited, ran } =
    shortcut;
  const folder = folders.find((one) => one.id === shortcut.folder);
  const day = (at: number): string =>
    formatSystemDate(system, new Date(at), { dateStyle: 'medium' });
  const line = (label: Message, value: string): React.ReactElement => (
    <Row justify="between" align="center">
      <Text size={12} tone="muted">
        {t(label)}
      </Text>
      <Text size={12}>{value}</Text>
    </Row>
  );
  return (
    <ScrollView
      style={{ layout: { flexGrow: 1, minHeight: px(0), padding: insets(0, 10, 14, 10) } }}
    >
      <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(10) } }}>
        <Card>
          <Row align="center" gapPx={10}>
            <Face glyph={glyph} hue={hue} size={38} />
            <Text
              size={14}
              weight={600}
              style={{ layout: { flexGrow: 1, width: px(0) }, typography: { truncate: true } }}
            >
              {name}
            </Text>
          </Row>
          <Row gapPx={6} wrap>
            <Button
              size="sm"
              onClick={() => session.set({ dialog: { kind: 'look', shortcut: id } })}
            >
              {t('Icon and Colour…')}
            </Button>
            <Button
              size="sm"
              onClick={() => session.set({ dialog: { kind: 'rename', shortcut: id } })}
            >
              {t('Rename…')}
            </Button>
          </Row>
        </Card>
        <Card>
          <Switch
            label="Pin in Menu Bar"
            about="At hand in the menu of shortcuts."
            on={menuBar}
            action={(on) => session.change(id, { menuBar: on })}
          />
          <Switch
            label="Use as Quick Action"
            about="Offered for files in Files."
            on={quickAction}
            action={(on) => session.change(id, { quickAction: on })}
          />
          <Switch
            label="Show in Share Sheet"
            about="Takes what other programs share."
            on={share}
            action={(on) => session.change(id, { share: on })}
          />
          <Switch
            label="Add to Dock"
            about="Runs from its own icon there."
            on={shortcut.dock === true}
            action={(on) => session.dock(id, on)}
          />
        </Card>
        <Card>
          <Row align="center" justify="between">
            <Text size={13} weight={500}>
              {t('Keyboard Shortcut')}
            </Text>
            <KeyRecorderPill
              accelerator={keys ?? null}
              recording={recording}
              onStartRecord={() => setRecording(true)}
              onCancel={() => setRecording(false)}
              onClear={() => {
                session.bind(id, null);
                setRecording(false);
              }}
              onCommit={(next) => {
                session.bind(id, next);
                setRecording(false);
              }}
            />
          </Row>
          <Row align="center" justify="between">
            <Text size={13} weight={500}>
              {t('Folder')}
            </Text>
            <ActionMenu
              open={filing}
              onOpenChange={setFiling}
              aria-label={t('Folder')}
              items={localizeMenu(folderMenu(session, shortcut), localize)}
              trigger={
                <Button size="sm" onClick={() => setFiling(!filing)}>
                  {folder?.name ?? t('No Folder')}
                </Button>
              }
            />
          </Row>
        </Card>
        <Card>
          {line('Created', day(created))}
          {line('Modified', day(edited))}
          {line('Last run', ran === undefined ? t('Never') : day(ran))}
        </Card>
        <Row gapPx={6} wrap>
          <Button size="sm" onClick={() => void session.export(id)}>
            {t('Export…')}
          </Button>
        </Row>
      </Box>
    </ScrollView>
  );
}
