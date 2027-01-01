/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { colorToken, corners, px, insets, pct, SolidMaterial, transparentColor } from '@kgx/ir';
import { useAdaptive } from '../../../adaptive/context.js';
import { Box, Row, ScrollView, Stack, Text } from '../../elements.js';
import { KgxIcon } from '../../icons/lucide.js';
import { Entry, EntryName, fill, flexible, selection, type View } from './entry.js';
import { Field } from './field.js';
import { gridOf, ICON_SIZES, NAME_HEIGHT } from './groups.js';
import { filePath, formatSize, itemCount, sortFiles, type FileItem } from './model.js';
import { CloudStatusBadge, FileIcon, FilePreview, FileTagDots } from './preview.js';
import { useUiLanguage, type UiLanguage } from '../../provider/language.js';

const HEADING = 30;

function itemSubtitle(item: FileItem, language: UiLanguage): string | undefined {
  if (item.children !== undefined || item.childCount !== undefined) {
    const count = item.childCount ?? item.children?.length;
    return count === undefined ? undefined : itemCount(count, language);
  }
  return item.size !== undefined ? formatSize(item.size, language) : undefined;
}

export function Grid({ view }: { view: View }) {
  const language = useUiLanguage();
  const icon = view.iconSize ?? ICON_SIZES.usual;
  const showInfo = view.showItemInfo === true;
  const textScale = useAdaptive((environment) => environment.textScale);
  const { count, width, height } = gridOf(view.width, icon, showInfo, textScale);
  let top = 12;
  const places = view.groups.flatMap(({ label, items }) => {
    if (label !== undefined) top += HEADING;
    const start = top;
    top += Math.ceil(items.length / count) * height;
    return items.map((item, index) => ({
      item,
      x: 4 + (index % count) * width,
      y: start + Math.floor(index / count) * height,
      width,
      height,
    }));
  });
  return (
    <ScrollView style={fill} shadowSizePx={0}>
      <Field view={view} places={places} style={{ layout: { minHeight: px(view.height) } }}>
        <Row
          wrap
          align="start"
          gapPx={0}
          style={{ layout: { padding: insets(12, 4), width: pct(100) } }}
        >
          {view.groups.flatMap(({ label, items }) => [
            ...(label === undefined
              ? []
              : [
                  <Row
                    key={'group' + label}
                    align="center"
                    style={{
                      layout: { width: pct(100), height: px(HEADING), padding: insets(0, 10) },
                    }}
                  >
                    <Text size={12} weight={600} tone="secondary">
                      {label}
                    </Text>
                  </Row>,
                ]),
            ...items.map((item) => {
              const active = view.selected.includes(item.id);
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
                      height: px(height),
                      alignItems: 'center',
                      padding: insets(0, 6),
                    },
                    material: selection(false),
                  }}
                >
                  <Row
                    justify="center"
                    style={{
                      layout: { width: px(icon + 14), height: px(icon + 14), flexShrink: 0 },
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
                    <FileIcon item={item} size={icon} />
                  </Row>
                  <Box
                    style={{
                      layout: {
                        maxWidth: pct(100),
                        maxHeight: px(NAME_HEIGHT * Math.max(1, textScale)),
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
                    <Row gapPx={4} justify="center" align="center">
                      <FileTagDots item={item} active={active} />
                      <EntryName
                        item={item}
                        view={view}
                        size={12}
                        weight={500}
                        align="center"
                        style={{
                          typography: { align: 'center', color: view.ink(active), lineHeight: 1.3 },
                        }}
                      />
                      <CloudStatusBadge item={item} active={active} size={12} />
                    </Row>
                  </Box>
                  {showInfo &&
                    (() => {
                      const info = itemSubtitle(item, language);
                      return info ? (
                        <Text
                          size={10.5}
                          style={{
                            layout: { maxWidth: pct(100) },
                            typography: {
                              align: 'center',
                              truncate: true,
                              color: colorToken('hueBlue', 0.88),
                              lineHeight: 1.2,
                            },
                          }}
                        >
                          {info}
                        </Text>
                      ) : null;
                    })()}
                </Entry>
              );
            }),
          ])}
        </Row>
      </Field>
    </ScrollView>
  );
}

export function Columns({ view }: { view: View }) {
  const path = filePath(view.items, view.selection);
  const last = path.at(-1);
  const columns = [
    view.items,
    ...path.flatMap((item) =>
      item.children ? [sortFiles(item.children, view.sort, view.foldersFirst)] : [],
    ),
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
            layout: { width: px(width), minHeight: px(0), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { right: { width: 1, color: view.colors.separator } },
            },
          }}
        >
          <Field
            view={view}
            places={files.map((item, index) => ({
              item,
              x: 7,
              y: 4 + index * 22,
              width: width - 14,
              height: 22,
            }))}
            style={{ layout: { padding: insets(4, 7), minHeight: px(view.height) } }}
          >
            {files.map((item) => {
              const inPath = path[skip + i]?.id === item.id;
              const active = (inPath && last === item) || view.selected.includes(item.id);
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
                  <EntryName
                    item={item}
                    view={view}
                    size={13}
                    style={{
                      layout: flexible.layout,
                      typography: { truncate: true, color: view.ink(active) },
                    }}
                  />
                  <FileTagDots item={item} active={active} />
                  <CloudStatusBadge item={item} active={active} size={12} />
                  {item.children && (
                    <KgxIcon name="chevron-right" size={10} color={view.ink(active)} />
                  )}
                </Entry>
              );
            })}
          </Field>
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

export function Gallery({ view }: { view: View }) {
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
