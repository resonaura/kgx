/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, px, insets, pct, SolidMaterial, transparentColor } from '@kgx/ir';
import { readingKey, useRtl } from '../../../adaptive/direction.js';
import { Box, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Entry, fill, flexible, selection, useFileSelection, type View } from './entry.js';
import { useControllable } from '../../kit/controllable.js';
import { filePath, sortFiles, type FileSort, type FileViewProps } from './model.js';
import { FileIcon, FilePreview, FileTagDots } from './preview.js';

import { FileTable } from './table.js';
function Grid({ view }: { view: View }) {
  const count = Math.max(1, Math.floor((view.width - 10) / 114));
  const width = Math.floor((view.width - 10) / count);
  return (
    <ScrollView style={fill} shadowSizePx={0}>
      <Row
        wrap
        align="start"
        gapPx={0}
        style={{ layout: { padding: insets(12, 4), width: pct(100) } }}
      >
        {view.items.map((item) => {
          const active = item.id === view.selection;
          return (
            <Entry
              key={item.id}
              view={view}
              item={item}
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  gap: px(2),
                  width: px(width),
                  height: px(116),
                  alignItems: 'center',
                  padding: insets(0, 6),
                },
                material: selection(false),
              }}
            >
              <Row
                justify="center"
                style={{
                  layout: { width: px(74), height: px(74), flexShrink: 0 },
                  corners: corners(view.radius(9)),
                  ...(view.retro
                    ? view.retro.selectionStyle(active)
                    : {
                        material: new SolidMaterial(
                          active ? colorToken('selectionHighlight') : transparentColor,
                        ),
                      }),
                }}
              >
                <FileIcon item={item} size={60} />
              </Row>
              <Box
                style={{
                  layout: {
                    maxWidth: pct(100),
                    maxHeight: px(35),
                    padding: insets(1, 4),
                    overflow: 'hidden',
                  },
                  ...(view.retro
                    ? view.retro.selectionStyle(active)
                    : {
                        corners: corners(view.radius(5)),
                        material: new SolidMaterial(active ? view.highlight : transparentColor),
                      }),
                }}
              >
                <Row gapPx={5} justify="center">
                  <FileTagDots item={item} active={active} />
                  <Text
                    size={12}
                    weight={500}
                    style={{
                      typography: { align: 'center', color: view.ink(active), lineHeight: 1.3 },
                    }}
                  >
                    {item.name}
                  </Text>
                </Row>
              </Box>
            </Entry>
          );
        })}
      </Row>
    </ScrollView>
  );
}

function Columns({ view }: { view: View }) {
  const path = filePath(view.items, view.selection);
  const last = path.at(-1);
  const columns = [
    view.items,
    ...path.flatMap((item) => (item.children ? [sortFiles(item.children, view.sort)] : [])),
  ];
  const preview = last && !last.children && view.width >= 290 ? last : null;
  const width = Math.max(
    144,
    Math.min(238, Math.floor(view.width / (columns.length + (preview ? 1 : 0)))),
  );
  const show = Math.max(1, Math.floor((view.width - (preview ? 160 : 0)) / width));
  const skip = Math.max(0, columns.length - show);
  return (
    <Row align="stretch" gapPx={0} style={fill}>
      {columns.slice(skip).map((files, i) => (
        <ScrollView
          key={path[skip + i - 1]?.id ?? 'root'}
          shadowSizePx={0}
          style={{
            layout: { width: px(width), minHeight: px(0), flexShrink: 0, padding: insets(4, 7) },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { right: { width: 1, color: view.colors.separator } },
            },
          }}
        >
          {files.map((item) => {
            const inPath = path[skip + i]?.id === item.id;
            const active = inPath && last === item;
            return (
              <Entry
                view={view}
                item={item}
                key={item.id}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'row',
                    alignItems: 'center',
                    width: pct(100),
                    height: px(22),
                    gap: px(6),
                    padding: insets(0, 6),
                  },
                  ...(view.retro && !inPath
                    ? view.retro.selectionStyle(active)
                    : view.retro && active
                      ? view.retro.selectionStyle(true)
                      : {
                          corners: corners(view.radius(7)),
                          material:
                            inPath && !active
                              ? new SolidMaterial(colorToken('selectionHighlight'))
                              : new SolidMaterial(active ? view.highlight : transparentColor),
                        }),
                }}
              >
                <FileIcon item={item} size={14} selected={active} />
                <Text
                  style={{
                    layout: flexible.layout,
                    typography: { truncate: true, color: view.ink(active) },
                  }}
                  size={13}
                >
                  {item.name}
                </Text>
                <FileTagDots item={item} active={active} />
                {item.children && (
                  <KgxIcon name="chevron-right" size={10} color={view.ink(active)} />
                )}
              </Entry>
            );
          })}
        </ScrollView>
      ))}
      {preview &&
        (view.preview ? (
          view.preview(preview)
        ) : (
          <FilePreview
            item={preview}
            onTag={view.onTag}
            size={Math.max(
              64,
              Math.min(
                300,
                (view.width - width * (columns.length - skip)) * 0.57,
                view.height * 0.49,
              ),
            )}
          />
        ))}
    </Row>
  );
}

function Gallery({ view }: { view: View }) {
  const selected = filePath(view.items, view.selection).at(-1) ?? view.items[0];
  if (!selected) return null;
  const inspector = view.width >= 400 ? Math.min(240, Math.round(view.width * 0.37)) : 0;
  const size = Math.max(
    38,
    Math.min((view.width - inspector) * 0.64, (view.height - 70) * 0.77, 480),
  );
  return (
    <Row align="stretch" gapPx={0} style={fill}>
      <Stack gapPx={0} style={{ layout: { width: px(view.width - inspector), minHeight: px(0) } }}>
        <Row justify="center" style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          <Entry
            item={selected}
            view={view}
            style={{ layout: { padding: insets(0) }, material: selection(false) }}
          >
            <FileIcon item={selected} size={size} />
          </Entry>
        </Row>
        <ScrollView
          orientation="horizontal"
          shadowSizePx={0}
          style={{ layout: { height: px(64), flexShrink: 0, width: pct(100) } }}
        >
          <Row gapPx={5} style={{ layout: { padding: insets(3, 6) } }}>
            {view.items.map((item) => (
              <Entry
                key={item.id}
                item={item}
                view={view}
                style={{
                  layout: {
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: px(54),
                    height: px(54),
                    padding: insets(0),
                  },
                  corners: corners(view.radius(6)),
                  material: new SolidMaterial(
                    selected === item ? colorToken('selectionHighlight') : transparentColor,
                  ),
                }}
              >
                <FileIcon item={item} size={44} />
              </Entry>
            ))}
          </Row>
        </ScrollView>
      </Stack>
      {inspector > 0 && (
        <Box
          style={{
            layout: { width: px(inspector), flexShrink: 0 },
            material: new SolidMaterial(view.colors.inspector),
          }}
        >
          {view.preview ? (
            view.preview(selected)
          ) : (
            <FilePreview item={selected} compact onTag={view.onTag} />
          )}
        </Box>
      )}
    </Row>
  );
}

export function FileView(props: FileViewProps) {
  const [selectionId, select] = useControllable<string | null>(
    props.selection,
    null,
    props.onSelectionChange,
  );
  const [sort, setSort] = useControllable<FileSort>(
    props.sort,
    { key: 'name' },
    props.onSortChange,
  );
  const [bounds, measure] = React.useState({ width: 580, height: 360 });
  const rtl = useRtl();
  const items = React.useMemo(() => sortFiles(props.items, sort), [props.items, sort]);
  const keyboardTarget = React.useRef<string | null>(null);
  const moveFocus = (id: string) => {
    keyboardTarget.current = id;
    select(id);
  };
  const handleKey: View['handleKey'] = (event) => {
    const current = filePath(items, selectionId).at(-1);
    if (event.key === 'Escape') {
      event.stopPropagation();
      select(null);
      return;
    }
    const key = readingKey(event.key, rtl);
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (keys.includes(event.key) && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      const parent = filePath(items, selectionId).at(-2);
      const siblings = parent?.children ? sortFiles(parent.children, sort) : items;
      const index = siblings.findIndex((entry) => entry.id === selectionId);
      const columns =
        props.mode === 'icons' ? Math.max(1, Math.floor((bounds.width - 10) / 114)) : 1;
      const delta =
        event.key === 'ArrowUp'
          ? -columns
          : event.key === 'ArrowDown'
            ? columns
            : key === 'ArrowLeft'
              ? -1
              : 1;
      if (key === 'ArrowLeft' && parent && props.mode === 'columns') {
        moveFocus(parent.id);
        return;
      }
      if (key === 'ArrowRight' && current?.children && props.mode === 'columns') {
        const first = sortFiles(current.children, sort)[0];
        if (first) moveFocus(first.id);
        return;
      }
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? siblings.length - 1
            : index < 0
              ? 0
              : index + delta;
      const entry = siblings[Math.max(0, Math.min(siblings.length - 1, next))];
      if (entry) moveFocus(entry.id);
      return;
    }
    if (event.key === 'Enter' && current) {
      event.preventDefault();
      event.stopPropagation();
      props.onOpen?.(current);
      return;
    }
    props.onFileKeyDown?.(event, current ?? null);
  };
  const view: View = {
    ...useFileSelection(),
    keyboardTarget,
    handleKey,
    ...props,
    ...bounds,
    sort,
    items,
    onSortChange: setSort,
    selection: selectionId,
    onSelectionChange: select,
  };
  return (
    <Stack
      gapPx={0}
      onLayout={measure}
      style={{ layout: { ...fill.layout, overflow: 'hidden' } }}
      ariaLabel="Files"
      tabIndex={0}
      onKeyDown={handleKey}
    >
      {items.length === 0 && props.empty !== undefined ? (
        props.empty
      ) : props.mode === 'list' ? (
        <FileTable view={view} />
      ) : props.mode === 'columns' ? (
        <Columns view={view} />
      ) : props.mode === 'gallery' ? (
        <Gallery view={view} />
      ) : (
        <Grid view={view} />
      )}
    </Stack>
  );
}
