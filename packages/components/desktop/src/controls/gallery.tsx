/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import type { Screen } from '@kgx/spaces';
import {
  Box,
  Button,
  Glass,
  KgxIcon,
  Pressable,
  Row,
  ScrollView,
  Stack,
  Text,
  TextInput,
} from '@kgx/ui';
import { BAR } from '@kgx/shell';
import { useShell } from '../view/context.js';
import { useWindowMaterial } from '../view/material.js';
import { CONTROL_CATALOG, CONTROL_CATEGORIES } from './catalog.js';
import { ControlGlassPreview, GalleryControlTile, tileMetrics } from './gallery-tile.js';
import { TahoeControlCenter } from './panel.js';
import type { ControlCategoryId, ControlDefinition } from './types.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

interface GalleryDragState {
  readonly def: ControlDefinition;
  readonly pointerId: number;
  readonly startX: number;
  readonly startY: number;
  readonly clientX: number;
  readonly clientY: number;
  readonly active: boolean;
}

/** macOS 26 Tahoe "Edit Controls" full-screen overlay with Liquid Glass gallery and drag-to-place. */
export const ControlCenterGallery = React.memo(function ControlCenterGallery({
  screen,
}: {
  readonly screen: Screen;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const shell = useShell();
  const vibrancy = useWindowMaterial('vibrancy');
  const cc = React.useSyncExternalStore(
    shell.controls.subscribe,
    shell.controls.state,
    shell.controls.state,
  );
  const [query, setQuery] = React.useState('');
  const [selectedCat, setSelectedCat] = React.useState<ControlCategoryId>('all');
  const dragRef = React.useRef<GalleryDragState | null>(null);
  const [drag, setDrag] = React.useState<GalleryDragState | null>(null);
  const liveRef = React.useRef({ screen, shell, pinned: cc.pinnedToMenuBar });
  liveRef.current = { screen, shell, pinned: cc.pinnedToMenuBar };

  React.useEffect(() => {
    if (!cc.editMode || typeof window === 'undefined') return undefined;
    const onKey = (ev: KeyboardEvent): void => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        dragRef.current = null;
        setDrag(null);
        shell.controls.setEditMode(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [cc.editMode, shell]);

  if (!cc.editMode) return null;

  const close = (): void => {
    dragRef.current = null;
    setDrag(null);
    shell.controls.setEditMode(false);
  };
  const q = query.trim().toLowerCase();

  const matching = CONTROL_CATALOG.filter((c) => {
    if (selectedCat !== 'all' && c.category !== selectedCat) return false;
    if (!q) return true;
    return `${c.label} ${localize(c.label)} ${c.shortLabel ?? ''} ${c.category} ${c.subcategory ?? ''}`
      .toLowerCase()
      .includes(q);
  });

  const sections: { readonly title: string; readonly items: readonly ControlDefinition[] }[] = [];
  if (selectedCat === 'all' && !q) {
    const suggested = CONTROL_CATALOG.filter((c) => c.suggested);
    if (suggested.length > 0) sections.push({ title: t('Suggestions'), items: suggested });
  }
  const bucketMap = new Map<string, ControlDefinition[]>();
  for (const item of matching) {
    const heading =
      item.subcategory ??
      CONTROL_CATEGORIES.find((cat) => cat.id === item.category)?.label ??
      item.category;
    const list = bucketMap.get(heading);
    if (list) list.push(item);
    else bucketMap.set(heading, [item]);
  }
  for (const [title, items] of bucketMap) sections.push({ title, items });

  const handleDragStart = (def: ControlDefinition, ev: HostSurfacePointerEvent): void => {
    if (ev.button !== 0) return;
    ev.setPointerCapture();
    dragRef.current = {
      def,
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      clientX: ev.clientX,
      clientY: ev.clientY,
      active: false,
    };
  };

  const handleDragMove = (ev: HostSurfacePointerEvent): void => {
    const d = dragRef.current;
    if (!d || d.pointerId !== ev.pointerId) return;
    const active = d.active || Math.hypot(ev.clientX - d.startX, ev.clientY - d.startY) > 6;
    if (!active) return;
    const next: GalleryDragState = { ...d, active: true, clientX: ev.clientX, clientY: ev.clientY };
    dragRef.current = next;
    setDrag(next);
  };

  const handleDragEnd = (ev: HostSurfacePointerEvent): void => {
    const finished = dragRef.current;
    if (!finished || finished.pointerId !== ev.pointerId) return;
    dragRef.current = null;
    setDrag(null);
    const { screen: scr, shell: sh, pinned } = liveRef.current;
    if (!finished.active) {
      sh.controls.addControl(finished.def.id);
      return;
    }
    const localX = ev.clientX - scr.frame.x;
    const localY = ev.clientY - scr.frame.y;
    if (localY <= BAR.height + 28) {
      if (!pinned.includes(finished.def.id)) sh.controls.togglePinToMenuBar(finished.def.id);
      return;
    }
    if (localX >= scr.frame.width - 380) sh.controls.addControl(finished.def.id);
  };

  const handleDragCancel = (): void => {
    dragRef.current = null;
    setDrag(null);
  };

  const galleryHeight = Math.min(680, Math.max(420, screen.frame.height - BAR.height - 96));
  const galleryWidth = Math.min(760, Math.max(520, screen.frame.width - 390));
  const dragOverMenuBar = drag?.active === true && drag.clientY - screen.frame.y <= BAR.height + 28;

  return (
    <Box
      role="dialog"
      ariaLabel={t('Edit Controls')}
      dataKind="control-center-gallery"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          close();
        }
      }}
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 6750 },
        pointerEvents: 'auto',
      }}
    >
      <Box
        ariaHidden
        onPress={close}
        style={{
          layout: { position: 'absolute', inset: insets(0) },
          material: new SolidMaterial(rgba(0, 0, 0, 0.16)),
        }}
      />

      {/* Menu Bar drop-zone hint while dragging a control upward */}
      {dragOverMenuBar && (
        <Box
          ariaHidden
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(160), top: px(4) },
              padding: insets(3, 12),
              zIndex: 6820,
            },
            corners: corners(12, 'round'),
            material: new SolidMaterial(colorToken('accent', 0.9)),
            pointerEvents: 'none',
          }}
        >
          <Text
            size={11.5}
            weight={600}
            style={{ typography: { color: colorToken('accentForeground') } }}
          >
            {t('Drop to Pin in Menu Bar')}
          </Text>
        </Box>
      )}

      {/* Frosted-Glass Controls Gallery Window */}
      <Box
        motion={{
          initial: { opacity: 0, scale: 0.96, y: 16 },
          animate: { opacity: drag?.active ? 0.65 : 1, scale: 1, y: 0 },
          durationMs: 220,
          ease: 'easeOut',
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: {
              left: px(Math.max(20, Math.round((screen.frame.width - galleryWidth - 348) / 2))),
              top: px(BAR.height + 16),
            },
            width: px(galleryWidth),
            height: px(galleryHeight),
            zIndex: 6760,
          },
        }}
      >
        <Glass
          paddingPx={0}
          radiusPx={24}
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              width: pct(100),
              height: pct(100),
              overflow: 'hidden',
            },
            material: vibrancy,
            shadows: [{ offsetX: 0, offsetY: 20, blurRadius: 52, color: colorToken('shadow') }],
          }}
        >
          <Stack
            gapPx={8}
            style={{
              layout: { width: px(220), height: pct(100), padding: insets(14, 10), flexShrink: 0 },
              border: {
                width: 0,
                style: 'solid',
                color: rgba(0, 0, 0, 0),
                sides: { right: { width: 1, color: colorToken('borderSubtle') } },
              },
            }}
          >
            <TextInput
              ariaLabel={t('Search Controls')}
              placeholder={t('Search Controls')}
              value={query}
              onChange={setQuery}
              style={{
                layout: { height: px(30), padding: insets(0, 10) },
                corners: corners(15, 'round'),
                material: new SolidMaterial(colorToken('controlFill')),
              }}
            />
            <ScrollView
              ariaLabel={t('Control Categories')}
              style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
            >
              <Stack gapPx={2} style={{ layout: { width: pct(100) } }}>
                {CONTROL_CATEGORIES.map((cat) => {
                  const active = selectedCat === cat.id;
                  return (
                    <Pressable
                      key={cat.id}
                      ariaLabel={localize(cat.label)}
                      ariaCurrent={active ? 'page' : undefined}
                      onActivate={() => setSelectedCat(cat.id)}
                      style={{
                        layout: {
                          width: pct(100),
                          padding: insets(7, 10),
                          display: 'flex',
                          direction: 'row',
                          alignItems: 'center',
                          gap: px(9),
                        },
                        corners: corners(9, 'round'),
                        material: new SolidMaterial(
                          active ? colorToken('textPrimary', 0.16) : rgba(0, 0, 0, 0),
                        ),
                        cursor: 'pointer',
                      }}
                    >
                      <KgxIcon
                        name={cat.icon}
                        size={15}
                        color={active ? colorToken('textPrimary') : colorToken('textSecondary')}
                      />
                      <Text
                        size={12.5}
                        weight={active ? 600 : 500}
                        style={{ typography: { truncate: true } }}
                      >
                        {localize(cat.label)}
                      </Text>
                    </Pressable>
                  );
                })}
              </Stack>
            </ScrollView>
          </Stack>

          <Stack style={{ layout: { flexGrow: 1, minWidth: px(0), height: pct(100) } }}>
            <ScrollView
              ariaLabel={t('Controls Library')}
              style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
            >
              <Stack gapPx={18} style={{ layout: { padding: insets(16, 18), width: pct(100) } }}>
                {selectedCat === 'all' && !q && (
                  <Glass paddingPx={14} radiusPx={16}>
                    <Stack gapPx={4}>
                      <Text size={14} weight={700} tone="primary">
                        {t("What's New")}
                      </Text>
                      <Text size={12} tone="secondary" style={{ typography: { lineHeight: 1.4 } }}>
                        {t(
                          'Control Centre is more flexible than ever — resize and rearrange items to customise and access what matters most to you. Drag favourite controls directly into Control Centre or the Menu Bar.',
                        )}
                      </Text>
                    </Stack>
                  </Glass>
                )}

                {sections.length === 0 ? (
                  <Box style={{ layout: { padding: insets(48, 12) } }}>
                    <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
                      {t('No matching controls')}
                    </Text>
                  </Box>
                ) : (
                  sections.map((section) => (
                    <Stack key={section.title} gapPx={12} style={{ layout: { width: pct(100) } }}>
                      <Text size={12.5} weight={600} tone="secondary">
                        {section.title}
                      </Text>
                      <Row wrap gapPx={14} align="start" style={{ layout: { width: pct(100) } }}>
                        {section.items.map((def) => (
                          <GalleryControlTile
                            key={def.id}
                            def={def}
                            pinned={cc.pinnedToMenuBar.includes(def.id)}
                            onAdd={(d) => shell.controls.addControl(d.id)}
                            onTogglePin={(id) => shell.controls.togglePinToMenuBar(id)}
                            onDragStart={handleDragStart}
                            onDragMove={handleDragMove}
                            onDragEnd={handleDragEnd}
                            onDragCancel={handleDragCancel}
                          />
                        ))}
                      </Row>
                    </Stack>
                  ))
                )}
              </Stack>
            </ScrollView>

            <Row
              justify="between"
              align="center"
              style={{
                layout: { height: px(48), padding: insets(0, 16), flexShrink: 0, width: pct(100) },
                border: {
                  width: 0,
                  style: 'solid',
                  color: rgba(0, 0, 0, 0),
                  sides: { top: { width: 1, color: colorToken('borderSubtle') } },
                },
              }}
            >
              <Text size={11.5} tone="secondary">
                {t('Drag a control to place it in Control Centre or Menu Bar…')}
              </Text>
              <Row gapPx={8} align="center">
                <Button size="sm" variant="ghost" onClick={() => shell.controls.resetLayout()}>
                  {t('Reset')}
                </Button>
                <Button size="sm" variant="primary" onClick={close}>
                  {t('Done')}
                </Button>
              </Row>
            </Row>
          </Stack>
        </Glass>
      </Box>

      {/* Right-hand Live Control Center in Edit Mode */}
      <Box
        style={{
          layout: {
            position: 'absolute',
            inset: { right: px(12), top: px(BAR.height + 8) },
            zIndex: 6765,
          },
        }}
      >
        <TahoeControlCenter editControlsMode onOpenStatus={() => undefined} />
      </Box>

      {/* Floating Ghost Preview following pointer during Gallery drag */}
      {drag?.active && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: {
                left: px(drag.clientX - screen.frame.x - tileMetrics(drag.def).w / 2),
                top: px(drag.clientY - screen.frame.y - tileMetrics(drag.def).h / 2),
              },
              zIndex: 6850,
            },
            pointerEvents: 'none',
          }}
        >
          <ControlGlassPreview def={drag.def} dragging />
        </Box>
      )}
    </Box>
  );
});
