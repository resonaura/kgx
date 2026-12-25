/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import { Box, KgxIcon, Pressable, Row, ScrollView, Stack, Text } from '@kgx/ui';
import { FileThumbnail, PdfPageThumb } from '../media/thumbnails.js';
import type { ViewerSession, ViewerState } from './session.js';

function MiniButton({
  label,
  icon,
  disabled,
  onPress,
}: {
  readonly label: string;
  readonly icon: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={disabled}
      stopPropagation
      onActivate={onPress}
      style={{
        layout: {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: px(22),
          height: px(20),
          padding: insets(0),
        },
        corners: corners(5, 'round'),
        material: new SolidMaterial(colorToken('textPrimary', 0.08)),
        opacity: disabled ? 0.3 : 1,
        states: { hover: { material: new SolidMaterial(colorToken('selectionHighlight')) } },
      }}
    >
      <KgxIcon name={icon} size={11} />
    </Pressable>
  );
}

/** Left Liquid Glass sidebar showing live PDF page thumbnails or folder filmstrip + quick folders. */
export function ViewerSidebar({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const folders = session.currentBridge.folders?.() ?? [];
  const isPdf = state.kind === 'pdf' && state.pdf !== null;

  return (
    <Stack gapPx={0} style={{ layout: { width: pct(100), height: pct(100), minHeight: px(0) } }}>
      {folders.length > 0 && (
        <Box
          style={{
            layout: { padding: insets(4, 10, 8, 10), flexShrink: 0 },
            border: {
              width: 0,
              style: 'solid',
              color: transparentColor,
              sides: { bottom: { width: 1, color: colorToken('separator') } },
            },
          }}
        >
          <Text
            size={10}
            weight={600}
            tone="muted"
            style={{ layout: { padding: insets(2, 6, 4, 6) } }}
          >
            LIBRARY
          </Text>
          <Stack gapPx={2}>
            {folders.map((folder) => {
              const active = state.folder === folder.id;
              return (
                <Pressable
                  key={folder.id}
                  ariaLabel={folder.label}
                  ariaPressed={active}
                  onActivate={() => void session.openFolder(folder.id)}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'row',
                      alignItems: 'center',
                      gap: px(7),
                      height: px(26),
                      padding: insets(0, 8),
                      width: pct(100),
                    },
                    corners: corners(7, 'round'),
                    material: new SolidMaterial(
                      active ? colorToken('selectionHighlight') : transparentColor,
                    ),
                    states: {
                      hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                    },
                  }}
                >
                  <KgxIcon name={folder.icon} size={13} color={colorToken('accent')} />
                  <Text
                    size={12}
                    weight={active ? 600 : 500}
                    style={{ typography: { truncate: true } }}
                  >
                    {folder.label}
                  </Text>
                </Pressable>
              );
            })}
          </Stack>
        </Box>
      )}

      {isPdf && state.pdf ? (
        <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          <Row
            justify="between"
            align="center"
            style={{ layout: { padding: insets(8, 12, 4, 12), flexShrink: 0 } }}
          >
            <Text size={10} weight={600} tone="muted">
              PAGES ({state.pdf.pages.length})
            </Text>
            <MiniButton
              label="Insert blank page"
              icon="plus"
              onPress={() => session.insertBlankPage()}
            />
          </Row>
          <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0) } }} shadowSizePx={0}>
            <Stack gapPx={12} align="center" style={{ layout: { padding: insets(8, 12, 16, 12) } }}>
              {state.pdf.pages.map((page, index) => {
                const active = index === state.pageIndex;
                return (
                  <Pressable
                    key={page.id}
                    ariaLabel={`Page ${index + 1}`}
                    ariaPressed={active}
                    onActivate={() => session.goPage(index)}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'column',
                        alignItems: 'center',
                        gap: px(5),
                        padding: insets(6),
                        width: pct(100),
                      },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(
                        active ? colorToken('selectionHighlight') : transparentColor,
                      ),
                      border: {
                        width: active ? 1.5 : 0,
                        style: 'solid',
                        color: active ? colorToken('accent') : transparentColor,
                      },
                    }}
                  >
                    <PdfPageThumb page={page} width={118} />
                    <Row justify="between" align="center" style={{ layout: { width: px(118) } }}>
                      <Text
                        size={11}
                        weight={active ? 700 : 500}
                        tone={active ? 'primary' : 'secondary'}
                      >
                        {index + 1}
                      </Text>
                      {active && (
                        <Row gapPx={3}>
                          <MiniButton
                            label="Move page up"
                            icon="arrow-up"
                            disabled={index === 0}
                            onPress={() => session.movePdfPage(index, -1)}
                          />
                          <MiniButton
                            label="Move page down"
                            icon="arrow-down"
                            disabled={index === (state.pdf?.pages.length ?? 1) - 1}
                            onPress={() => session.movePdfPage(index, 1)}
                          />
                          <MiniButton
                            label="Delete page"
                            icon="trash"
                            disabled={(state.pdf?.pages.length ?? 0) <= 1}
                            onPress={() => session.deletePdfPage(index)}
                          />
                        </Row>
                      )}
                    </Row>
                  </Pressable>
                );
              })}
            </Stack>
          </ScrollView>
        </Stack>
      ) : (
        <Stack gapPx={0} style={{ layout: { flexGrow: 1, minHeight: px(0) } }}>
          <Row
            justify="between"
            align="center"
            style={{ layout: { padding: insets(8, 12, 4, 12), flexShrink: 0 } }}
          >
            <Text size={10} weight={600} tone="muted">
              ITEMS ({state.siblings.length})
            </Text>
          </Row>
          <ScrollView style={{ layout: { flexGrow: 1, minHeight: px(0) } }} shadowSizePx={0}>
            <Stack gapPx={8} align="center" style={{ layout: { padding: insets(6, 10, 16, 10) } }}>
              {state.siblings.map((entry) => {
                const active = entry.id === state.activeId;
                return (
                  <Pressable
                    key={entry.id}
                    ariaLabel={entry.name}
                    ariaPressed={active}
                    onActivate={() => void session.openEntry(entry, state.siblings)}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'column',
                        alignItems: 'center',
                        gap: px(5),
                        padding: insets(6),
                        width: pct(100),
                      },
                      corners: corners(10, 'round'),
                      material: new SolidMaterial(
                        active ? colorToken('selectionHighlight') : transparentColor,
                      ),
                      border: {
                        width: active ? 1.5 : 0,
                        style: 'solid',
                        color: active ? colorToken('accent') : transparentColor,
                      },
                      states: {
                        hover: { material: new SolidMaterial(colorToken('selectionHighlight')) },
                      },
                    }}
                  >
                    <FileThumbnail
                      id={entry.id}
                      name={entry.name}
                      bridge={session.currentBridge}
                      size={112}
                      revision={active ? state.revision : 0}
                    />
                    <Text
                      size={11}
                      weight={active ? 600 : 400}
                      tone={active ? 'primary' : 'secondary'}
                      style={{ layout: { maxWidth: px(136) }, typography: { truncate: true } }}
                    >
                      {entry.name}
                    </Text>
                  </Pressable>
                );
              })}
            </Stack>
          </ScrollView>
        </Stack>
      )}
    </Stack>
  );
}

/** Apple Preview-style Contact Sheet grid view for all PDF pages or folder media items. */
export function ContactSheet({
  session,
  state,
}: {
  readonly session: ViewerSession;
  readonly state: ViewerState;
}): React.ReactElement {
  const isPdf = state.kind === 'pdf' && state.pdf !== null;
  return (
    <ScrollView
      ariaLabel="Contact Sheet"
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Row
        wrap
        gapPx={18}
        align="start"
        style={{ layout: { padding: insets(24), width: pct(100) } }}
      >
        {isPdf && state.pdf
          ? state.pdf.pages.map((page, index) => {
              const active = index === state.pageIndex;
              return (
                <Pressable
                  key={page.id}
                  ariaLabel={`Open Page ${index + 1}`}
                  onActivate={() => session.goPage(index)}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'column',
                      alignItems: 'center',
                      gap: px(8),
                      padding: insets(10),
                    },
                    corners: corners(12, 'round'),
                    material: new SolidMaterial(
                      active ? colorToken('selectionHighlight') : rgba(255, 255, 255, 0.04),
                    ),
                    border: {
                      width: active ? 2 : 1,
                      style: 'solid',
                      color: active ? colorToken('accent') : colorToken('separator'),
                    },
                  }}
                >
                  <PdfPageThumb page={page} width={156} />
                  <Text size={12} weight={600}>
                    Page {index + 1}
                  </Text>
                </Pressable>
              );
            })
          : state.siblings.map((entry) => {
              const active = entry.id === state.activeId;
              return (
                <Pressable
                  key={entry.id}
                  ariaLabel={`Open ${entry.name}`}
                  onActivate={() => {
                    session.set({ contactSheet: false });
                    void session.openEntry(entry, state.siblings);
                  }}
                  style={{
                    layout: {
                      display: 'flex',
                      direction: 'column',
                      alignItems: 'center',
                      gap: px(8),
                      padding: insets(10),
                      width: px(164),
                    },
                    corners: corners(12, 'round'),
                    material: new SolidMaterial(
                      active ? colorToken('selectionHighlight') : rgba(255, 255, 255, 0.04),
                    ),
                    border: {
                      width: active ? 2 : 1,
                      style: 'solid',
                      color: active ? colorToken('accent') : colorToken('separator'),
                    },
                  }}
                >
                  <FileThumbnail
                    id={entry.id}
                    name={entry.name}
                    bridge={session.currentBridge}
                    size={136}
                    revision={active ? state.revision : 0}
                  />
                  <Text
                    size={12}
                    weight={500}
                    style={{ layout: { maxWidth: px(144) }, typography: { truncate: true } }}
                  >
                    {entry.name}
                  </Text>
                </Pressable>
              );
            })}
      </Row>
    </ScrollView>
  );
}
