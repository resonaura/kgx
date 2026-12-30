/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useCast } from '../cast/panels.js';
import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  rgba,
  SolidMaterial,
  type UiStyleSpec,
} from '@kgx/ir';
import { VolumeIcon } from '@kgx/shell';
import { Box, Glass, KgxIcon, Pressable, Row, Slider, Stack, Text } from '@kgx/ui';
import { usePort, useShell } from '../view/context.js';
import { resolveControlStatus, runControlAction } from './actions.js';
import { CONTROL_BY_ID } from './catalog.js';
import { RemoveBadge, ResizeArcHandle, useContrastAccentOnWhite } from './resize-handle.js';
import { CONTROL_GRID } from './store.js';
import type { ControlCenterState, ControlSlotRect } from './types.js';
import { ControlGlyph } from './glyph.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';

const ACTIVE_LIGHT_BG = rgba(255, 255, 255, 0.94);

export const ControlTile = React.memo(function ControlTile({
  slot,
  cc,
  slots,
  onOpenStatus,
}: {
  readonly slot: ControlSlotRect;
  readonly cc: ControlCenterState;
  readonly slots: readonly ControlSlotRect[];
  readonly onOpenStatus: (id: string | null) => void;
}): React.ReactElement | null {
  const t = useTranslation();
  const localize = useLocalize();
  const shell = useShell();
  const accentOnWhite = useContrastAccentOnWhite();
  const sound = usePort(shell.ports.sound);
  const casting = useCast(shell.ports.cast);
  const display = usePort(shell.ports.display);
  const dragRef = React.useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    moved: boolean;
  } | null>(null);
  const [dragVisual, setDragVisual] = React.useState<{
    readonly dx: number;
    readonly dy: number;
  } | null>(null);
  const dropCtxRef = React.useRef({ slot, slots, shell });
  dropCtxRef.current = { slot, slots, shell };

  const def = CONTROL_BY_ID.get(slot.controlId);
  if (!def) return null;

  const status = resolveControlStatus(slot.controlId, shell, cc);
  const edit = cc.editMode;
  const canResize = def.supportedSizes.length > 1;
  const isCircle = slot.size === '1x1';
  const isPill = slot.size === '2x1';
  const radius = isCircle || isPill ? Math.round(slot.height / 2) : 26;
  const shapeCorners =
    isCircle || isPill ? corners(radius, 'round') : corners(radius, 'superellipse', 1.4);

  const tileShellStyle: UiStyleSpec = {
    layout: {
      position: 'relative',
      width: px(slot.width),
      height: px(slot.height),
      overflow: 'hidden',
    },
    corners: shapeCorners,
    shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 10, color: colorToken('shadow', 0.32) }],
  };

  const onDragDown = (ev: HostSurfacePointerEvent): void => {
    if (ev.button !== 0) return;
    ev.setPointerCapture();
    dragRef.current = {
      pointerId: ev.pointerId,
      startX: ev.clientX,
      startY: ev.clientY,
      dx: 0,
      dy: 0,
      moved: false,
    };
  };

  const onDragMove = (ev: HostSurfacePointerEvent): void => {
    const d = dragRef.current;
    if (!d || d.pointerId !== ev.pointerId) return;
    d.dx = ev.clientX - d.startX;
    d.dy = ev.clientY - d.startY;
    if (!d.moved && Math.hypot(d.dx, d.dy) < 5) return;
    d.moved = true;
    setDragVisual({ dx: d.dx, dy: d.dy });
  };

  const onDragUp = (ev: HostSurfacePointerEvent): void => {
    const d = dragRef.current;
    if (!d || d.pointerId !== ev.pointerId) return;
    dragRef.current = null;
    setDragVisual(null);
    if (!d.moved) return;
    const { slot: cur, slots: all, shell: sh } = dropCtxRef.current;
    const dropCx = cur.x + cur.width / 2 + d.dx;
    const dropCy = cur.y + cur.height / 2 + d.dy;
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < all.length; i += 1) {
      const other = all[i]!;
      const dist = Math.hypot(
        dropCx - (other.x + other.width / 2),
        dropCy - (other.y + other.height / 2),
      );
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestIdx >= 0 && bestDist < CONTROL_GRID.width) {
      sh.controls.moveControl(cur.instanceId, bestIdx);
    }
  };

  let body: React.ReactElement;

  if (
    slot.controlId === 'display' ||
    slot.controlId === 'sound' ||
    slot.controlId === 'keyboard-brightness'
  ) {
    const isSound = slot.controlId === 'sound';
    const isKb = slot.controlId === 'keyboard-brightness';
    const value = isSound
      ? sound.muted
        ? 0
        : sound.volume
      : isKb
        ? (display.keyboardBrightness ?? cc.display.keyboardBrightness)
        : (display.brightness ?? 80);
    const onChange = (val: number): void => {
      if (isSound) shell.setVolume(val);
      else if (isKb) {
        const rounded = Math.round(val);
        shell.controls.setDisplayEffect('keyboardBrightness', rounded);
        shell.ports.display.setKeyboardBrightness?.(rounded);
      } else shell.ports.display.setBrightness(val);
    };
    body = (
      <Glass paddingPx={0} radiusPx={radius} style={tileShellStyle}>
        <Stack
          gapPx={6}
          justify="center"
          style={{ layout: { width: pct(100), height: pct(100), padding: insets(10, 14) } }}
        >
          <Text size={12.5} weight={600} tone="primary">
            {localize(def.shortLabel ?? def.label)}
          </Text>
          <Row align="center" gapPx={8} style={{ layout: { width: pct(100) } }}>
            {isSound ? (
              <VolumeIcon level={0} plain size={15} color={colorToken('textSecondary')} />
            ) : (
              <KgxIcon
                name={isKb ? 'keyboard' : 'sun'}
                size={14}
                color={colorToken('textSecondary')}
              />
            )}
            <Box style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Slider
                aria-label={localize(def.label)}
                min={0}
                max={100}
                value={value}
                onChange={onChange}
              />
            </Box>
            {isSound && slot.size === '4x1' && (
              <>
                <VolumeIcon level={value} size={17} color={colorToken('textPrimary')} />
                <Pressable
                  ariaLabel={t('Sound Output')}
                  onActivate={() => !edit && onOpenStatus('sound')}
                  style={{
                    layout: {
                      width: px(28),
                      height: px(28),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    },
                    corners: corners(14, 'round'),
                    material: new SolidMaterial(colorToken('textPrimary', 0.14)),
                    cursor: 'pointer',
                  }}
                >
                  <KgxIcon name="radio" size={14} color={colorToken('textPrimary')} />
                </Pressable>
              </>
            )}
            {!isSound && slot.size === '4x1' && (
              <KgxIcon name="sun" size={16} color={colorToken('textPrimary')} />
            )}
          </Row>
        </Stack>
      </Glass>
    );
  } else if (slot.controlId === 'now-playing') {
    const media = casting.media;
    const np = media
      ? {
          playing: media.playing,
          title: media.media?.title,
          artist: casting.devices.find((d) => d.id === media.id)?.name,
        }
      : cc.nowPlaying;
    body = (
      <Glass paddingPx={0} radiusPx={radius} style={tileShellStyle}>
        <Stack
          justify="between"
          style={{ layout: { width: pct(100), height: pct(100), padding: insets(12, 14) } }}
        >
          <Row align="center" gapPx={10}>
            <Box
              style={{
                layout: {
                  width: px(slot.size === '2x2' ? 42 : 34),
                  height: px(slot.size === '2x2' ? 42 : 34),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                },
                corners: corners(10, 'superellipse', 1.4),
                material: new SolidMaterial(
                  np.playing ? colorToken('accent', 0.28) : colorToken('textPrimary', 0.12),
                ),
              }}
            >
              <KgxIcon
                name="music"
                size={18}
                color={np.playing ? colorToken('accent') : colorToken('textSecondary')}
              />
            </Box>
            {slot.size === '2x2' && (
              <Pressable
                ariaLabel={t('Sound Output')}
                onActivate={() => !edit && onOpenStatus('sound')}
              >
                <KgxIcon name="volume-2" size={17} />
              </Pressable>
            )}
            {slot.size !== '2x2' && (
              <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                <Text size={13} weight={600} style={{ typography: { truncate: true } }}>
                  {np.title}
                </Text>
                {np.artist && (
                  <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                    {np.artist}
                  </Text>
                )}
              </Stack>
            )}
          </Row>
          {slot.size === '2x2' && (
            <Stack gapPx={1}>
              <Text size={13.5} weight={600} style={{ typography: { truncate: true } }}>
                {np.title}
              </Text>
              {np.artist && (
                <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                  {np.artist}
                </Text>
              )}
            </Stack>
          )}
          <Row justify="between" align="center" style={{ layout: { padding: insets(0, 6) } }}>
            <Pressable
              ariaLabel={t('Previous Track')}
              onActivate={() => !edit && shell.controls.stepNowPlaying(-1)}
              style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
            >
              <KgxIcon name="chevron-left" size={18} color={colorToken('textSecondary')} />
            </Pressable>
            <Pressable
              ariaLabel={t(np.playing ? 'castPause' : 'castPlay')}
              onActivate={() =>
                !edit &&
                (media
                  ? shell.ports.cast?.control(media.id, 'media', {
                      action: media.playing ? 'pause' : 'play',
                    })
                  : shell.controls.toggleNowPlaying())
              }
              style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
            >
              <KgxIcon
                name={np.playing ? 'pause' : 'play'}
                size={20}
                color={colorToken('textPrimary')}
              />
            </Pressable>
            <Pressable
              ariaLabel={t('Next Track')}
              onActivate={() => !edit && shell.controls.stepNowPlaying(1)}
              style={{ layout: { padding: insets(4) }, cursor: 'pointer' }}
            >
              <KgxIcon name="chevron-right" size={18} color={colorToken('textSecondary')} />
            </Pressable>
          </Row>
        </Stack>
      </Glass>
    );
  } else if (isCircle) {
    const active = status.active;
    const isSolidActive = active && def.kind === 'toggle';
    body = isSolidActive ? (
      <Pressable
        ariaLabel={localize(def.label)}
        ariaPressed={active}
        onActivate={() => !edit && runControlAction(slot.controlId, shell, onOpenStatus)}
        style={{
          layout: {
            width: px(slot.width),
            height: px(slot.height),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          },
          corners: corners(radius, 'round'),
          material: new SolidMaterial(ACTIVE_LIGHT_BG),
          shadows: [{ offsetX: 0, offsetY: 3, blurRadius: 10, color: colorToken('shadow', 0.28) }],
          typography: {
            color: slot.controlId === 'dark-mode' ? rgba(18, 18, 22, 0.94) : accentOnWhite,
          },
          cursor: edit ? 'grab' : 'pointer',
        }}
      >
        <ControlGlyph
          control={def}
          size={24}
          color={slot.controlId === 'dark-mode' ? rgba(18, 18, 22, 0.94) : accentOnWhite}
        />
      </Pressable>
    ) : (
      <Glass paddingPx={0} radiusPx={radius} style={tileShellStyle}>
        <Pressable
          ariaLabel={localize(def.label)}
          ariaPressed={def.kind === 'toggle' ? active : undefined}
          onActivate={() => !edit && runControlAction(slot.controlId, shell, onOpenStatus)}
          style={{
            layout: {
              width: pct(100),
              height: pct(100),
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            },
            cursor: edit ? 'grab' : 'pointer',
          }}
        >
          <ControlGlyph control={def} size={23} color={colorToken('textPrimary')} />
        </Pressable>
      </Glass>
    );
  } else {
    const active = status.active;
    body = (
      <Glass paddingPx={0} radiusPx={radius} style={tileShellStyle}>
        <Pressable
          ariaLabel={localize(def.label)}
          ariaPressed={def.kind === 'toggle' ? active : undefined}
          onActivate={() => !edit && runControlAction(slot.controlId, shell, onOpenStatus)}
          style={{
            layout: {
              width: pct(100),
              height: pct(100),
              display: 'flex',
              direction: slot.size === '2x2' ? 'column' : 'row',
              alignItems: slot.size === '2x2' ? 'start' : 'center',
              justifyContent: slot.size === '2x2' ? 'between' : 'start',
              gap: px(9),
              padding: insets(8, 11),
            },
            cursor: edit ? 'grab' : 'pointer',
          }}
        >
          <Box
            style={{
              layout: {
                width: px(36),
                height: px(36),
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              },
              corners: corners(18, 'round'),
              material: new SolidMaterial(
                active ? ACTIVE_LIGHT_BG : colorToken('textPrimary', 0.15),
              ),
              typography: { color: active ? accentOnWhite : colorToken('textPrimary') },
            }}
          >
            <ControlGlyph
              control={def}
              size={17}
              color={active ? accentOnWhite : colorToken('textPrimary')}
            />
          </Box>
          <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Text
              size={12.5}
              weight={600}
              style={{ typography: { maxLines: 2, lineHeight: 1.12 } }}
            >
              {localize(def.shortLabel ?? def.label)}
            </Text>
            {status.detail && (
              <Text size={11} tone="secondary" style={{ typography: { truncate: true } }}>
                {status.detail}
              </Text>
            )}
          </Stack>
        </Pressable>
      </Glass>
    );
  }

  return (
    <Box
      dataKind="control-tile"
      dataAttrs={{ 'data-control-id': slot.controlId, 'data-size': slot.size }}
      style={{
        layout: {
          position: 'absolute',
          inset: { left: px(slot.x), top: px(slot.y) },
          width: px(slot.width),
          height: px(slot.height),
          ...(dragVisual ? { zIndex: 40 } : {}),
        },
        ...(dragVisual
          ? {
              transform: { translateX: dragVisual.dx, translateY: dragVisual.dy, scale: 1.04 },
              opacity: 0.92,
            }
          : {}),
      }}
    >
      {body}
      {edit && (
        <>
          <Box
            ariaLabel={t('Drag {name} to reorder', { name: localize(def.label) })}
            onPointerDownEvent={onDragDown}
            onPointerMoveEvent={onDragMove}
            onPointerUpEvent={onDragUp}
            onPointerCancel={() => {
              dragRef.current = null;
              setDragVisual(null);
            }}
            style={{
              layout: { position: 'absolute', inset: insets(0), zIndex: 5 },
              corners: shapeCorners,
              cursor: 'grab',
            }}
          />
          <RemoveBadge
            label={localize(def.label)}
            onRemove={() => shell.controls.removeControl(slot.instanceId)}
          />
          {canResize && (
            <ResizeArcHandle
              radius={radius}
              supportedSizes={def.supportedSizes}
              currentSize={slot.size}
              onResize={(next) => shell.controls.resizeControl(slot.instanceId, next)}
            />
          )}
        </>
      )}
    </Box>
  );
});
