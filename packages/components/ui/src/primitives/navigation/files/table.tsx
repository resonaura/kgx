/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  px,
  insets,
  pct,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
} from '@kgx/ir';
import { Box, Pressable, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Entry, EntryName, fill, flexible, selection, type View } from './entry.js';

import { fileKind, formatDate, formatSize, sortFiles, sortLabels, type FileItem } from './model.js';
import { Field } from './field.js';
import { CloudStatusBadge, FileIcon, FileTagDots } from './preview.js';
import { useUiLanguage } from '../../provider/language.js';

export function FileTable({ view }: { view: View }) {
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());
  const rows: ({ item: FileItem; depth: number } | { label: string })[] = [];
  function append(items: readonly FileItem[], depth: number) {
    for (const item of items) {
      rows.push({ item, depth });
      if (item.children && expanded.has(item.id))
        append(sortFiles(item.children, view.sort, view.foldersFirst), depth + 1);
    }
  }
  for (const { label, items } of view.groups) {
    if (label !== undefined) rows.push({ label });
    append(items, 0);
  }
  const toggle = (item: FileItem) => {
    const { id } = item;
    if (!expanded.has(id)) view.onExpand?.(item);
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  };
  const language = useUiLanguage();
  const { say } = language;
  const columns = [
    { key: 'name', width: 0 },
    { key: 'modified', width: 170 },
    { key: 'size', width: 78 },
    { key: 'kind', width: 124 },
  ] as const;
  const collectionColumns = [
    { key: 'name', width: 0 },
    { key: 'kind', width: 115 },
    { key: 'opened', width: view.width >= 600 ? 206 : 165 },
  ] as const;
  const visible = view.collection
    ? collectionColumns.slice(0, view.width >= 455 ? 3 : view.width >= 300 ? 2 : 1)
    : columns.slice(0, view.width >= 620 ? 4 : view.width >= 470 ? 3 : view.width >= 370 ? 2 : 1);
  const retro = view.retro;
  const pad = retro ? (retro.kind === 'classic' ? 0 : 4) : 10;
  const rowHeight =
    retro?.kind === 'metro' || retro?.kind === 'acryl' ? 26 : retro?.kind === 'fluent' ? 28 : 20;
  return (
    <Stack gapPx={0} style={fill}>
      <Row
        gapPx={0}
        style={
          retro
            ? {
                layout: { padding: insets(0, pad), height: px(24), flexShrink: 0 },
                material: retro.columnHeader.material,
                border: retro.columnHeader.border,
              }
            : {
                layout: { padding: insets(0, pad), height: px(28), flexShrink: 0 },
                border: {
                  width: 0,
                  style: 'solid',
                  color: transparentColor,
                  sides: { bottom: { width: 1, color: view.colors.separator } },
                },
              }
        }
      >
        {visible.map(({ key, width }) => {
          const current = key === view.sort.key;
          return (
            <Pressable
              key={key}
              ariaLabel={say('Sort by {key}', { key: say(sortLabels[key]) })}
              ariaPressed={current}
              onActivate={() =>
                view.onSortChange({ key, descending: current && !view.sort.descending })
              }
              style={
                retro
                  ? {
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        justifyContent: 'between',
                        height: pct(100),
                        ...(width ? { width: px(width), flexShrink: 0 } : { flexGrow: 1 }),
                        padding: insets(0, 6, 0, width ? 6 : 24),
                      },
                      ...retro.columnHeader,
                    }
                  : {
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        justifyContent: 'between',
                        height: px(16),
                        ...(width ? { width: px(width), flexShrink: 0 } : { flexGrow: 1 }),
                        padding: insets(0, 6, 0, width ? 6 : 38),
                      },
                      material: selection(false),
                      border: {
                        width: 0,
                        style: 'solid',
                        color: transparentColor,
                        sides: { right: { width: 0.5, color: view.colors.separator } },
                      },
                    }
              }
            >
              <Text size={11} weight={current ? 600 : 400} tone={current ? 'primary' : 'secondary'}>
                {say(sortLabels[key])}
              </Text>
              {current && (
                <KgxIcon name={view.sort.descending ? 'chevron-down' : 'chevron-up'} size={11} />
              )}
            </Pressable>
          );
        })}
      </Row>
      <ScrollView style={fill} shadowSizePx={0}>
        <Field
          view={view}
          places={rows.flatMap((row, index) =>
            'label' in row
              ? []
              : [
                  {
                    item: row.item,
                    x: pad,
                    y: (retro ? 0 : 4) + index * rowHeight,
                    width: view.width - pad * 2,
                    height: rowHeight,
                  },
                ],
          )}
          style={{
            layout: {
              padding: insets(retro ? 0 : 4, pad, 0, pad),
              minHeight: px(view.height - 32),
            },
          }}
        >
          {Array.from(
            { length: Math.max(rows.length, Math.floor((view.height - 32) / rowHeight)) },
            (_, index) => {
              const row = rows[index];
              if (row && 'label' in row)
                return (
                  <Row
                    key={'group' + row.label}
                    style={{ layout: { height: px(rowHeight), padding: insets(0, 6) } }}
                  >
                    <Text size={11} weight={600} tone="secondary">
                      {row.label}
                    </Text>
                  </Row>
                );
              const item = row?.item;
              const active = !!item && view.selected.includes(item.id);
              const style: UiStyleSpec = retro
                ? {
                    layout: { height: px(rowHeight), flexShrink: 0 },
                    ...(active
                      ? retro.selectionStyle(true)
                      : {
                          corners: corners(retro.rowRadius),
                          material: new SolidMaterial(
                            index % 2 ? retro.alternateRow : transparentColor,
                          ),
                        }),
                  }
                : {
                    layout: { height: px(20), flexShrink: 0 },
                    corners: corners(view.radius(6)),
                    material: new SolidMaterial(
                      active
                        ? view.highlight
                        : index % 2
                          ? view.colors.alternateRow
                          : transparentColor,
                    ),
                  };
              if (!row || !item) return <Box key={'stripe' + index} ariaHidden style={style} />;
              return (
                <Row gapPx={0} style={style} key={item.id}>
                  <Box
                    style={{
                      layout: {
                        width: px(16 + row.depth * 13),
                        flexShrink: 0,
                        display: 'flex',
                        alignItems: 'end',
                        direction: 'column',
                      },
                    }}
                  >
                    {item.children && !view.collection && (
                      <Pressable
                        ariaLabel={say(
                          expanded.has(item.id) ? 'Collapse {name}' : 'Expand {name}',
                          {
                            name: item.name,
                          },
                        )}
                        ariaExpanded={expanded.has(item.id)}
                        onActivate={() => toggle(item)}
                        style={{
                          layout: {
                            width: px(16),
                            height: px(20),
                            display: 'flex',
                            justifyContent: 'center',
                            alignItems: 'center',
                            padding: insets(0),
                          },
                          material: selection(false),
                        }}
                      >
                        <KgxIcon
                          name={expanded.has(item.id) ? 'chevron-down' : 'chevron-right'}
                          size={12}
                          color={view.ink(active)}
                        />
                      </Pressable>
                    )}
                  </Box>
                  <Stack gapPx={0} style={flexible}>
                    <Entry
                      view={view}
                      item={item}
                      style={{
                        layout: {
                          display: 'flex',
                          direction: 'row',
                          alignItems: 'center',
                          width: pct(100),
                          height: px(rowHeight),
                          padding: insets(0),
                        },
                        material: selection(false),
                      }}
                    >
                      <FileIcon item={item} size={14} selected={active} />
                      <EntryName
                        item={item}
                        view={view}
                        size={13}
                        style={{
                          ...flexible,
                          layout: { ...flexible.layout, margin: insets(0, 6) },
                          typography: { truncate: true, color: view.ink(active) },
                        }}
                      />
                      <FileTagDots item={item} active={active} trailing />
                      <CloudStatusBadge item={item} active={active} size={13} />
                      {visible.slice(1).map(({ key, width }) => (
                        <Text
                          key={key}
                          size={12}
                          style={{
                            layout: { width: px(width), flexShrink: 0, padding: insets(0, 6) },
                            typography: {
                              truncate: true,
                              align: key === 'size' ? 'right' : 'left',
                              color: active ? view.ink(true) : colorToken('textSecondary'),
                            },
                          }}
                        >
                          {key === 'modified'
                            ? formatDate(item.modified, language)
                            : key === 'opened'
                              ? item.opened === undefined
                                ? '--'
                                : formatDate(item.opened, language)
                              : key === 'size'
                                ? formatSize(item.size, language)
                                : say(fileKind(item))}
                        </Text>
                      ))}
                    </Entry>
                  </Stack>
                </Row>
              );
            },
          )}
        </Field>
      </ScrollView>
    </Stack>
  );
}
