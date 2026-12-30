/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Image,
  KgxIcon,
  Pressable,
  ScrollView,
  SearchField,
  Text,
  useKeyStyle,
} from '@kgx/ui';
import type { Port } from '../core/ports.js';
import { useTranslation } from '../locale/i18n.js';
import { SystemWindow, useClosingKeys } from '../system/frame.js';
import { usePortSelector, useShell } from '../view/context.js';
import type { ClipboardHistoryEntry, ClipboardHistoryState, ClipboardItemKind } from './types.js';

type FilterKind = 'all' | ClipboardItemKind;

const EMPTY_STATE: ClipboardHistoryState = { entries: [] };
const EMPTY_PORT: Port<ClipboardHistoryState> = {
  state: () => EMPTY_STATE,
  subscribe: () => () => undefined,
};

function relativeAge(timestamp: number): string {
  const sec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (sec < 10) return 'now';
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m`;
  const hrs = Math.floor(min / 60);
  if (hrs < 24) return `${hrs}h`;
  return `${Math.floor(hrs / 24)}d`;
}

function iconForKind(kind: ClipboardItemKind): 'file-text' | 'image' | 'folder' {
  if (kind === 'image') return 'image';
  if (kind === 'files') return 'folder';
  return 'file-text';
}

/** macOS-style floating Clipboard History picker (`⇧⌘V`) supporting text, images, and files. */
export function ClipboardHistoryPicker({
  onClose,
}: {
  readonly onClose: () => void;
}): React.ReactElement {
  const t = useTranslation();
  const shell = useShell();
  const keyStyle = useKeyStyle();
  const port = shell.ports.clipboard;
  const allEntries = usePortSelector(port ?? EMPTY_PORT, (state) => state.entries);

  const [query, setQuery] = React.useState('');
  const [filter, setFilter] = React.useState<FilterKind>('all');
  const [selectedId, setSelectedId] = React.useState<string | null>(
    () => allEntries[0]?.id ?? null,
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return allEntries.filter((entry) => {
      if (filter !== 'all' && entry.kind !== filter) return false;
      if (!q) return true;
      return (
        entry.preview.toLowerCase().includes(q) ||
        (entry.text?.toLowerCase().includes(q) ?? false) ||
        (entry.sourceApp?.toLowerCase().includes(q) ?? false) ||
        (entry.files?.some((f) => f.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [allEntries, filter, query]);

  const selected = filtered.find((e) => e.id === selectedId) ?? filtered[0] ?? null;

  const activate = React.useCallback(
    (entry: ClipboardHistoryEntry | null) => {
      if (!entry || !port) return;
      port.paste(entry.id);
      onClose();
    },
    [port, onClose],
  );

  useClosingKeys(onClose);

  React.useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (filtered.length === 0) return;
      const idx = Math.max(
        0,
        filtered.findIndex((e) => e.id === selected?.id),
      );
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        setSelectedId(filtered[Math.min(filtered.length - 1, idx + 1)]?.id ?? null);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setSelectedId(filtered[Math.max(0, idx - 1)]?.id ?? null);
      } else if (event.key === 'Enter' && selected) {
        event.preventDefault();
        activate(selected);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activate, filtered, selected]);

  const filters: readonly { readonly id: FilterKind; readonly label: string }[] = [
    { id: 'all', label: t('All') },
    { id: 'text', label: t('Text') },
    { id: 'image', label: t('Images') },
    { id: 'files', label: t('Files') },
  ];

  return (
    <SystemWindow
      kind="clipboard-history-dialog"
      title={t('Clipboard History')}
      width={460}
      height={430}
      onClose={onClose}
    >
      <Box
        style={{
          layout: {
            width: pct(100),
            height: pct(100),
            display: 'flex',
            direction: 'column',
            padding: insets(10, 16, 14, 16),
            gap: px(10),
          },
        }}
      >
        <SearchField
          size="sm"
          fullWidth
          autoFocus
          clearable
          value={query}
          placeholder={t('Search clipboard…')}
          onChange={setQuery}
        />

        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              gap: px(6),
              alignItems: 'center',
            },
          }}
        >
          {filters.map((item) => {
            const active = filter === item.id;
            return (
              <Pressable
                key={item.id}
                onPress={() => setFilter(item.id)}
                style={{
                  layout: { padding: insets(4, 10) },
                  corners: corners(999, 'round'),
                  material: new SolidMaterial(
                    active ? colorToken('accent') : colorToken('surface', 0.55),
                  ),
                  selectNone: true,
                }}
              >
                <Text
                  size={11.5}
                  weight={active ? 600 : 500}
                  style={{
                    typography: {
                      color: colorToken(active ? 'accentForeground' : 'textSecondary'),
                    },
                  }}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </Box>

        <Box
          style={{
            layout: { width: pct(100), height: px(280), overflow: 'hidden' },
            corners: corners(10, 'superellipse', 1.2),
            material: new SolidMaterial(colorToken('surface', 0.72)),
            border: { width: 0.5, style: 'solid', color: colorToken('separator') },
          }}
        >
          {filtered.length === 0 ? (
            <Box
              style={{
                layout: {
                  width: pct(100),
                  height: pct(100),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: insets(16),
                },
              }}
            >
              <Text size={13} style={{ typography: { color: colorToken('textSecondary') } }}>
                {t('No clipboard items yet')}
              </Text>
            </Box>
          ) : (
            <ScrollView style={{ layout: { width: pct(100), height: pct(100) } }}>
              <Box
                role="listbox"
                ariaLabel={t('Clipboard History')}
                style={{
                  layout: { display: 'flex', direction: 'column', padding: insets(4) },
                }}
              >
                {filtered.map((entry) => {
                  const active = entry.id === selected?.id;
                  return (
                    <Pressable
                      key={entry.id}
                      role="option"
                      ariaSelected={active}
                      onPress={() => {
                        if (active) activate(entry);
                        else setSelectedId(entry.id);
                      }}
                      style={{
                        layout: {
                          width: pct(100),
                          padding: insets(7, 10),
                          display: 'flex',
                          direction: 'row',
                          alignItems: 'center',
                          gap: px(10),
                        },
                        corners: corners(7, 'superellipse', 1.2),
                        material: active ? new SolidMaterial(colorToken('accent')) : undefined,
                        selectNone: true,
                      }}
                    >
                      {entry.kind === 'image' && entry.imageDataUrl ? (
                        <Box
                          style={{
                            layout: {
                              width: px(36),
                              height: px(28),
                              overflow: 'hidden',
                              flexShrink: 0,
                            },
                            corners: corners(5, 'round'),
                          }}
                        >
                          <Image
                            src={entry.imageDataUrl}
                            alt={entry.preview}
                            objectFit="cover"
                            style={{ layout: { width: px(36), height: px(28) } }}
                          />
                        </Box>
                      ) : (
                        <KgxIcon
                          name={iconForKind(entry.kind)}
                          size={16}
                          color={colorToken(active ? 'accentForeground' : 'textSecondary')}
                        />
                      )}
                      <Box
                        style={{
                          layout: {
                            flexGrow: 1,
                            minWidth: px(0),
                            display: 'flex',
                            direction: 'column',
                            gap: px(2),
                          },
                        }}
                      >
                        <Text
                          size={12.5}
                          weight={active ? 600 : 400}
                          style={{
                            typography: {
                              truncate: true,
                              color: colorToken(active ? 'accentForeground' : 'textPrimary'),
                            },
                          }}
                        >
                          {entry.preview}
                        </Text>
                        <Text
                          size={10.5}
                          style={{
                            typography: {
                              truncate: true,
                              color: colorToken(
                                active ? 'accentForeground' : 'textSecondary',
                                active ? 0.8 : 1,
                              ),
                            },
                          }}
                        >
                          {[entry.sourceApp, relativeAge(entry.createdAt)]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </Box>
                      <Pressable
                        ariaLabel={entry.pinned ? t('Unpin') : t('Pin')}
                        stopPropagation
                        onPress={() => port?.togglePin(entry.id)}
                        style={{ layout: { padding: insets(4) } }}
                      >
                        <KgxIcon
                          name="pin"
                          size={13}
                          color={colorToken(
                            active ? 'accentForeground' : entry.pinned ? 'accent' : 'textMuted',
                          )}
                        />
                      </Pressable>
                      <Pressable
                        ariaLabel={t('Remove')}
                        stopPropagation
                        onPress={() => port?.remove(entry.id)}
                        style={{ layout: { padding: insets(4) } }}
                      >
                        <KgxIcon
                          name="x"
                          size={13}
                          color={colorToken(active ? 'accentForeground' : 'textMuted')}
                        />
                      </Pressable>
                    </Pressable>
                  );
                })}
              </Box>
            </ScrollView>
          )}
        </Box>

        <Box
          style={{
            layout: {
              width: pct(100),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              gap: px(10),
            },
          }}
        >
          <Button
            size="sm"
            disabled={allEntries.every((e) => e.pinned)}
            onClick={() => port?.clear(true)}
          >
            {t('Clear History')}
          </Button>
          <Text size={11} style={{ typography: { color: colorToken('textSecondary') } }}>
            {t(keyStyle === 'control' ? 'clipboardHintControl' : 'clipboardHintCommand')}
          </Text>
          <Button
            variant="primary"
            size="sm"
            disabled={selected === null}
            onClick={() => activate(selected)}
          >
            {t('Copy')}
          </Button>
        </Box>
      </Box>
    </SystemWindow>
  );
}
