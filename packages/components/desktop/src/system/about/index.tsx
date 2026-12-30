/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px } from '@kgx/ir';
import { Box, Button, Text } from '@kgx/ui';
import type { ComputerKind, SystemAboutInfo } from '../../core/ports.js';
import { useTranslation } from '../../locale/i18n.js';
import { usePort, usePortSelector, useShell } from '../../view/context.js';
import { SystemWindow, useClosingKeys } from '../frame.js';
import { ComputerPicture } from './computer.js';

const NAMES: Readonly<Record<ComputerKind, string>> = {
  laptop: 'Yuzu Air',
  'all-in-one': 'Yuzu One',
  tower: 'Yuzu Tower',
  mini: 'Yuzu Mini',
};

/** What a page can say of the computer it is on. One with a battery is a laptop. */
function fallbackAbout(battery: boolean): SystemAboutInfo {
  const nav = typeof globalThis.navigator !== 'undefined' ? globalThis.navigator : undefined;
  const mem =
    nav && 'deviceMemory' in nav && typeof nav.deviceMemory === 'number'
      ? `${nav.deviceMemory} GB`
      : '—';
  return {
    kind: battery ? 'laptop' : 'all-in-one',
    chip: nav?.hardwareConcurrency ? `${nav.hardwareConcurrency}-Core CPU` : '—',
    memory: mem,
    disk: 'YuzuOS',
    osVersion: '0.1.0-alpha.0',
  };
}

/** What this computer is, in a window that is as high as what it says. */
export function AboutComputer({ onClose }: { readonly onClose: () => void }): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const apps = usePort(shell.ports.apps);
  const battery = usePortSelector(shell.ports.battery, ({ available }) => available);
  const info = shell.ports.about ?? fallbackAbout(battery);
  const kind = info.kind ?? (battery ? 'laptop' : 'all-in-one');
  useClosingKeys(onClose);

  const settingsApp = apps.installed.find(
    (entry) =>
      entry.id === 'settings' ||
      entry.id.endsWith('.settings') ||
      entry.name.toLowerCase().includes('settings'),
  );

  const rows: readonly (readonly [string, string])[] = [
    [t('Chip'), info.chip],
    [t('memory'), info.memory],
    [t('Startup disk'), info.disk],
    ...(info.serial ? [[t('serial'), info.serial] as const] : []),
    ['YuzuOS', info.osVersion],
  ];

  const height = 294 + rows.length * 22 + (info.subtitle ? 18 : 0) + (settingsApp ? 40 : 0);

  return (
    <SystemWindow
      kind="about-computer"
      title={t('About This Computer')}
      width={300}
      height={height - 44}
      untitled
      onClose={onClose}
    >
      <Box
        style={{
          layout: {
            width: pct(100),
            display: 'flex',
            direction: 'column',
            alignItems: 'center',
            padding: insets(2, 22, 18, 22),
            gap: px(14),
          },
        }}
      >
        <Box style={{ layout: { padding: insets(8, 0, 4, 0) } }}>
          <ComputerPicture kind={kind} />
        </Box>

        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              alignItems: 'center',
              gap: px(3),
            },
          }}
        >
          <Text size={22} weight={700} style={{ typography: { align: 'center' } }}>
            {info.model ?? NAMES[kind]}
          </Text>
          {info.subtitle && (
            <Text
              size={12}
              style={{ typography: { color: colorToken('textMuted'), align: 'center' } }}
            >
              {info.subtitle}
            </Text>
          )}
        </Box>

        <Box
          style={{
            layout: {
              width: pct(100),
              display: 'flex',
              direction: 'column',
              gap: px(5),
              padding: insets(4, 0),
            },
          }}
        >
          {rows.map(([label, value]) => (
            <Box
              key={label}
              style={{
                layout: {
                  width: pct(100),
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'baseline',
                  gap: px(10),
                },
              }}
            >
              <Box style={{ layout: { width: px(102), flexShrink: 0 } }}>
                <Text
                  size={12}
                  weight={500}
                  style={{ typography: { color: colorToken('textSecondary'), align: 'right' } }}
                >
                  {label}
                </Text>
              </Box>
              <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
                <Text size={12} style={{ typography: { truncate: true } }}>
                  {value}
                </Text>
              </Box>
            </Box>
          ))}
        </Box>

        {settingsApp && (
          <Button
            size="sm"
            onClick={() => {
              onClose();
              shell.open(settingsApp.id);
            }}
          >
            {t('More Info…')}
          </Button>
        )}

        <Text size={10} style={{ typography: { color: colorToken('textMuted'), align: 'center' } }}>
          YuzuOS • KazumiGX
        </Text>
      </Box>
    </SystemWindow>
  );
}
