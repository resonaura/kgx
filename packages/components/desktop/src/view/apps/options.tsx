/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { px } from '@kgx/ir';
import { Box, Button, Dropdown, KgxIcon, Row, Text } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { Message } from '../../locale/messages.js';
import type { DeskWishes } from '../../system/desk.js';
import { useShell, useShellSelector } from '../context.js';

/** The menu of the panel: how the programs stand, and which view shows them. */
export function AppsOptions(): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const desk = useShellSelector((state) => state.wishes.desk);
  const set = (next: Partial<DeskWishes>): void => shell.wish({ desk: { ...desk, ...next } });
  const entries: readonly {
    readonly id: string;
    readonly label: Message;
    readonly on: boolean;
    readonly act: () => void;
  }[] = [
    {
      id: 'grid',
      label: 'appsGrid',
      on: desk.appsLayout === 'grid',
      act: () => set({ appsLayout: 'grid' }),
    },
    {
      id: 'list',
      label: 'appsList',
      on: desk.appsLayout === 'list',
      act: () => set({ appsLayout: 'list' }),
    },
    { id: 'whole', label: 'appsWhole', on: false, act: () => set({ appsView: 'launchpad' }) },
  ];
  return (
    <Dropdown>
      <Dropdown.Trigger>
        <Button
          size="sm"
          variant="ghost"
          aria-label={t('appsOptions')}
          icon={<KgxIcon name="more-horizontal" size={16} />}
        />
      </Dropdown.Trigger>
      <Dropdown.Popover>
        <Dropdown.Menu aria-label={t('appsOptions')}>
          {entries.map(({ id, label, on, act }) => (
            <Dropdown.Item key={id} id={id} textValue={t(label)} onAction={act}>
              <Row gapPx={8} align="center">
                <Box ariaHidden style={{ layout: { width: px(13), flexShrink: 0 } }}>
                  {on && <KgxIcon name="check" size={13} />}
                </Box>
                <Text size={13}>{t(label)}</Text>
              </Row>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
