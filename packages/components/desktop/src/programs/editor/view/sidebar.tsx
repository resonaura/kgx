/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, KgxIcon, Pressable, ScrollView, Text } from '@kgx/ui';
import type { DiskEntry } from '../host.js';
import { extractOutline } from '../model/outline.js';
import type { EditorSession } from '../session.js';
import { ACCENT, CLEAR } from '../surface/look.js';
import { useEditorState } from './parts.js';
import { useTranslation, useLocalize } from '../../../locale/i18n.js';
import { shownName } from '../untitled.js';

function SidebarSwitch({
  value,
  hasDisk,
  onChange,
}: {
  readonly value: 'outline' | 'files';
  readonly hasDisk: boolean;
  readonly onChange: (next: 'outline' | 'files') => void;
}) {
  const localize = useLocalize();
  return (
    <Box
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          gap: px(4),
          padding: insets(4, 10, 8, 10),
        },
      }}
    >
      {(
        [
          ['outline', 'Outline'],
          ['files', hasDisk ? 'Files' : 'Open'],
        ] as const
      ).map(([id, label]) => {
        const active = value === id;
        return (
          <Pressable
            key={id}
            ariaPressed={active}
            onActivate={() => onChange(id)}
            style={{
              layout: {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexGrow: 1,
                height: px(26),
                padding: insets(0, 8),
              },
              corners: corners(7, 'superellipse', 1.4),
              material: new SolidMaterial(
                active ? colorToken('selectionHighlight') : colorToken('textPrimary', 0.04),
              ),
            }}
          >
            <Text size={12} weight={active ? 600 : 500} tone={active ? 'primary' : 'secondary'}>
              {localize(label)}
            </Text>
          </Pressable>
        );
      })}
    </Box>
  );
}

function OutlinePane({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
  const tab = session.activeTab();
  const { draft } = React.useSyncExternalStore(
    tab.writer.subscribe,
    tab.writer.state,
    tab.writer.state,
  );
  const items = React.useMemo(
    () => extractOutline(draft.blocks, tab.mode, tab.language),
    [draft.blocks, tab.mode, tab.language],
  );
  const headBlock = draft.choice.head.block;

  if (items.length === 0) {
    return (
      <Box style={{ layout: { padding: insets(20, 14) } }}>
        <Text size={12} tone="muted">
          {tab.mode === 'rich'
            ? t('Headings appear here as an outline.')
            : t('Functions, types, and headings appear here.')}
        </Text>
      </Box>
    );
  }

  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', gap: px(2), padding: insets(0, 8, 16, 8) },
      }}
    >
      {items.map((item) => {
        const active = item.blockId === headBlock;
        return (
          <Pressable
            key={`${item.blockId}-${item.line}`}
            onActivate={() => session.jumpToBlock(item.blockId)}
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(6),
                width: pct(100),
                padding: insets(5, 8, 5, 8 + Math.max(0, item.level - 1) * 10),
              },
              corners: corners(7, 'superellipse', 1.4),
              material: new SolidMaterial(active ? ACCENT : CLEAR),
              states: {
                hover: {
                  material: new SolidMaterial(active ? ACCENT : colorToken('textPrimary', 0.07)),
                },
              },
            }}
          >
            <Text
              size={12}
              weight={item.level === 1 ? 600 : 400}
              style={{
                layout: { flexGrow: 1, minWidth: px(0) },
                typography: {
                  truncate: true,
                  color: colorToken(active ? 'accentForeground' : 'textPrimary'),
                },
              }}
            >
              {item.label}
            </Text>
            <Text
              mono
              size={10.5}
              style={{
                layout: { flexShrink: 0 },
                typography: {
                  tabularNums: true,
                  color: colorToken(active ? 'accentForeground' : 'textMuted', active ? 0.8 : 0.7),
                },
              }}
            >
              {String(item.line)}
            </Text>
          </Pressable>
        );
      })}
    </Box>
  );
}

function FilesPane({ session }: { readonly session: EditorSession }) {
  const localize = useLocalize();
  const t = useTranslation();
  const { tabs, activeId } = useEditorState(session);
  const disk = session.host.disk;
  const [folder, setFolder] = React.useState(disk?.places[0]?.path ?? '');
  const [entries, setEntries] = React.useState<readonly DiskEntry[]>([]);

  React.useEffect(() => {
    if (!disk || !folder) return undefined;
    let cancelled = false;
    const load = (): void => {
      disk
        .list(folder)
        .then((list) => {
          if (!cancelled) setEntries(list);
        })
        .catch(() => {
          if (!cancelled) setEntries([]);
        });
    };
    load();
    const stop = disk.watch?.(folder, load);
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [disk, folder]);

  return (
    <Box
      style={{
        layout: { display: 'flex', direction: 'column', gap: px(10), padding: insets(0, 8, 16, 8) },
      }}
    >
      <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(2) } }}>
        <Text
          size={10.5}
          weight={600}
          tone="muted"
          style={{ layout: { padding: insets(2, 8) }, typography: { uppercase: true } }}
        >
          {t('Open Tabs')}
        </Text>
        {tabs.map((tab) => {
          const active = tab.id === activeId;
          return (
            <Pressable
              key={tab.id}
              onActivate={() => session.selectTab(tab.id)}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(6),
                  width: pct(100),
                  padding: insets(5, 8),
                },
                corners: corners(7, 'superellipse', 1.4),
                material: new SolidMaterial(active ? ACCENT : CLEAR),
                states: {
                  hover: {
                    material: new SolidMaterial(active ? ACCENT : colorToken('textPrimary', 0.07)),
                  },
                },
              }}
            >
              <KgxIcon
                name="file"
                size={13}
                color={colorToken(active ? 'accentForeground' : 'textSecondary')}
              />
              <Text
                size={12}
                weight={active ? 600 : 400}
                style={{
                  layout: { flexGrow: 1, minWidth: px(0) },
                  typography: {
                    truncate: true,
                    color: colorToken(active ? 'accentForeground' : 'textPrimary'),
                  },
                }}
              >
                {shownName(tab, t)}
              </Text>
              {tab.dirty && (
                <Text
                  size={12}
                  style={{
                    typography: { color: colorToken(active ? 'accentForeground' : 'accent') },
                  }}
                >
                  •
                </Text>
              )}
            </Pressable>
          );
        })}
      </Box>

      {disk && (
        <Box style={{ layout: { display: 'flex', direction: 'column', gap: px(4) } }}>
          <Text
            size={10.5}
            weight={600}
            tone="muted"
            style={{ layout: { padding: insets(2, 8) }, typography: { uppercase: true } }}
          >
            {t('Disk')}
          </Text>
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                wrap: 'wrap',
                gap: px(3),
                padding: insets(0, 4),
              },
            }}
          >
            {disk.places.map((place) => {
              const selected = folder === place.path;
              return (
                <Pressable
                  key={place.id}
                  onActivate={() => setFolder(place.path)}
                  style={{
                    layout: { padding: insets(3, 7) },
                    corners: corners(6, 'superellipse', 1.4),
                    material: new SolidMaterial(
                      selected ? colorToken('accent', 0.18) : colorToken('textPrimary', 0.05),
                    ),
                  }}
                >
                  <Text
                    size={11}
                    weight={selected ? 600 : 400}
                    style={{
                      typography: { color: colorToken(selected ? 'accent' : 'textSecondary') },
                    }}
                  >
                    {localize(place.label)}
                  </Text>
                </Pressable>
              );
            })}
          </Box>
          {folder.includes('/') && !disk.places.some(({ path }) => path === folder) && (
            <Pressable
              onActivate={() => setFolder(folder.slice(0, folder.lastIndexOf('/')) || '/')}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(6),
                  width: pct(100),
                  padding: insets(4, 8),
                },
                corners: corners(6, 'superellipse', 1.4),
                material: new SolidMaterial(CLEAR),
                states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.07)) } },
              }}
            >
              <KgxIcon name="chevron-left" size={13} color={colorToken('textSecondary')} />
              <Text size={12} weight={600} style={{ typography: { truncate: true } }}>
                {folder.slice(folder.lastIndexOf('/') + 1)}
              </Text>
            </Pressable>
          )}
          {entries.map((entry) => (
            <Pressable
              key={entry.path}
              onActivate={() => {
                if (entry.kind === 'folder') setFolder(entry.path);
                else void session.openPath(entry.path);
              }}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'row',
                  alignItems: 'center',
                  gap: px(6),
                  width: pct(100),
                  padding: insets(4, 8),
                },
                corners: corners(6, 'superellipse', 1.4),
                material: new SolidMaterial(CLEAR),
                states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.07)) } },
              }}
            >
              <KgxIcon
                name={entry.kind === 'folder' ? 'folder' : 'file'}
                size={13}
                color={colorToken(entry.kind === 'folder' ? 'accent' : 'textSecondary')}
              />
              <Text size={12} tone="primary" style={{ typography: { truncate: true } }}>
                {entry.name}
              </Text>
            </Pressable>
          ))}
        </Box>
      )}
    </Box>
  );
}

/** Collapsible sidebar providing live document Outline and quick Files/Tabs switcher. */
export function EditorSidebar({ session }: { readonly session: EditorSession }) {
  const { sidebarTab } = useEditorState(session);
  return (
    <Box
      style={{ layout: { display: 'flex', direction: 'column', flexGrow: 1, minHeight: px(0) } }}
    >
      <SidebarSwitch
        value={sidebarTab}
        hasDisk={session.host.disk !== undefined}
        onChange={(next) => session.set({ sidebarTab: next })}
      />
      <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}>
        {sidebarTab === 'outline' ? (
          <OutlinePane session={session} />
        ) : (
          <FilesPane session={session} />
        )}
      </ScrollView>
    </Box>
  );
}
