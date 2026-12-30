/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { Box, Button, Pressable, ScrollView, Text, useKeyStyle } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { SystemWindow } from './frame.js';
import { howOf, pick, type Picked, type PickHow } from './picked.js';
import { useApps, useShell, useShellSelector } from '../view/context.js';

/** macOS-style "Force Quit Applications" floating window (`⌥⌘⎋`). */
export function ForceQuitApplications({
  onClose,
}: {
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const apps = useApps();
  const keyStyle = useKeyStyle();
  const runningIds = useShellSelector((state) => state.desktop.apps);
  const desktopApp = shell.ports.apps.desktopApp;

  const entries = React.useMemo(() => runningIds.map((id) => apps.of(id)), [runningIds, apps]);
  const ids = entries.map(({ id }) => id);
  const [chosen, setChosen] = React.useState<Picked>(() => ({
    ids: new Set(ids.slice(0, 1)),
    anchor: ids[0] ?? null,
  }));
  // Those that are gone meanwhile are not chosen any more.
  const picked = ids.filter((id) => chosen.ids.has(id));
  const choose = (id: string, how: PickHow): void =>
    setChosen((before) => pick(before, ids, id, how));

  const forceQuit = (): void => {
    const { quit, forceQuit: end = quit } = shell.ports.apps;
    for (const id of picked) end(id);
  };

  /** The line that the arrows go on from. */
  const [lead, setLead] = React.useState<string | null>(ids[0] ?? null);
  const onKey = (event: HostKeyEvent): void => {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    const all = event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey);
    if (step !== 0) {
      const at = lead === null ? -1 : ids.indexOf(lead);
      const next = ids[Math.max(0, Math.min(ids.length - 1, at + step))];
      if (next === undefined) return;
      setLead(next);
      choose(next, event.shiftKey ? 'range' : 'one');
    } else if (all) setChosen({ ids: new Set(ids), anchor: ids[0] ?? null });
    else if (event.key === 'Enter') forceQuit();
    else return;
    event.preventDefault();
  };

  const isDesktop = picked.length === 1 && picked[0] === desktopApp;

  return (
    <SystemWindow
      kind="force-quit-dialog"
      title={t('Force Quit Applications')}
      width={384}
      height={350}
      onKeyDown={onKey}
      onClose={onClose}
    >
      <Box
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            direction: 'column',
            padding: insets(10, 18, 16, 18),
            gap: px(12),
          },
        }}
      >
        <Text size={13} style={{ typography: { lineHeight: 1.35 } }}>
          {t('forceQuitDescription')}
        </Text>

        <Box
          style={{
            layout: {
              width: pct(100),
              height: px(228),
              overflow: 'hidden',
            },
            corners: corners(8, 'superellipse', 1.2),
            material: new SolidMaterial(colorToken('surface', 0.72)),
            border: { width: 0.5, style: 'solid', color: colorToken('separator') },
          }}
        >
          <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
            <Box
              role="listbox"
              ariaLabel={t('Force Quit Applications')}
              ariaMultiSelectable
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  padding: insets(4, 0),
                },
              }}
            >
              {entries.map((entry) => {
                const active = chosen.ids.has(entry.id);
                return (
                  <Pressable
                    key={entry.id}
                    role="option"
                    ariaSelected={active}
                    onPress={(event) => {
                      setLead(entry.id);
                      choose(entry.id, howOf(event));
                    }}
                    style={{
                      layout: {
                        width: pct(100),
                        height: px(30),
                        padding: insets(0, 10),
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        gap: px(9),
                      },
                      material: active ? new SolidMaterial(colorToken('accent')) : undefined,
                      selectNone: true,
                    }}
                  >
                    <AppIcon icon={entry.icon} name={entry.name} size={20} />
                    <Text
                      size={13}
                      weight={active ? 600 : 400}
                      style={{
                        typography: {
                          truncate: true,
                          color: colorToken(active ? 'accentForeground' : 'textPrimary'),
                        },
                      }}
                    >
                      {entry.name}
                    </Text>
                  </Pressable>
                );
              })}
            </Box>
          </ScrollView>
        </Box>

        <Box
          style={{
            layout: {
              width: pct(100),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(12),
              padding: insets(2, 0, 0, 0),
            },
          }}
        >
          <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
            <Text
              size={11}
              style={{ typography: { color: colorToken('textSecondary'), lineHeight: 1.3 } }}
            >
              {t(keyStyle === 'control' ? 'forceQuitHintControl' : 'forceQuitHintCommand')}
            </Text>
          </Box>
          <Button variant="primary" size="sm" disabled={picked.length === 0} onClick={forceQuit}>
            {isDesktop ? t('Relaunch') : t('Force Quit')}
          </Button>
        </Box>
      </Box>
    </SystemWindow>
  );
}
