/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { AppIcon } from '@kgx/shell';
import { Box, Button, Pressable, ScrollView, Text, useKeyStyle } from '@kgx/ui';
import { useTranslation } from '../locale/i18n.js';
import { SystemWindow, useClosingKeys } from './frame.js';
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
  const [selectedId, setSelectedId] = React.useState<string | null>(() => entries[0]?.id ?? null);

  const selected = entries.find((entry) => entry.id === selectedId)?.id ?? entries[0]?.id ?? null;

  const triggerForceQuit = React.useCallback(
    (id: string | null) => {
      if (!id) return;
      if (shell.ports.apps.forceQuit) shell.ports.apps.forceQuit(id);
      else shell.ports.apps.quit(id);
    },
    [shell],
  );

  useClosingKeys(onClose);

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (entries.length === 0) return;
      const idx = Math.max(
        0,
        entries.findIndex((entry) => entry.id === selected),
      );
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedId(entries[Math.min(entries.length - 1, idx + 1)]?.id ?? null);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedId(entries[Math.max(0, idx - 1)]?.id ?? null);
      } else if (event.key === 'Enter' && selected) {
        event.preventDefault();
        triggerForceQuit(selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entries, selected, triggerForceQuit]);

  const isDesktop = selected !== null && selected === desktopApp;

  return (
    <SystemWindow
      kind="force-quit-dialog"
      title={t('Force Quit Applications')}
      width={384}
      height={350}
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
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  padding: insets(4, 0),
                },
              }}
            >
              {entries.map((entry) => {
                const active = entry.id === selected;
                return (
                  <Pressable
                    key={entry.id}
                    role="option"
                    ariaSelected={active}
                    onPress={() => setSelectedId(entry.id)}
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
          <Button
            variant="primary"
            size="sm"
            disabled={selected === null}
            onClick={() => triggerForceQuit(selected)}
          >
            {isDesktop ? t('Relaunch') : t('Force Quit')}
          </Button>
        </Box>
      </Box>
    </SystemWindow>
  );
}
