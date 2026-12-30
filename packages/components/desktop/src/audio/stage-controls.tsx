/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, pct, SolidMaterial } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import { Box, Button, Canvas, Row, Section, Slider, Toggle, useKgxUi } from '@kgx/ui';
import { Choice } from '../settings/controls.js';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { useSystemTimeLocale } from '../locale/system.js';
import {
  clamp,
  lengthLabel,
  member as createMember,
  type Member,
  type Position,
  type Role,
  type SpatialRoomScene,
} from './sync.js';
import type { Device } from './studio.js';

export type RoomTemplate = 'desktop' | 'theater' | 'hybrid' | 'multiroom';

export function applyRoomTemplate(
  tpl: RoomTemplate,
  members: readonly Member[],
  available: readonly Device[] = [],
): { readonly scene: Partial<SpatialRoomScene>; readonly members: Member[] } {
  const specs: Record<
    RoomTemplate,
    {
      readonly width: number;
      readonly depth: number;
      readonly height: number;
      readonly surface: SpatialRoomScene['surface'];
      readonly listener: Position;
      readonly slots: readonly {
        readonly x: number;
        readonly y: number;
        readonly z: number;
        readonly yaw: number;
        readonly role: Role;
      }[];
    }
  > = {
    desktop: {
      width: 3.6,
      depth: 3.2,
      height: 2.6,
      surface: 'studio',
      listener: { x: 1.8, y: 1.15, z: 2.1 },
      slots: [
        { x: 0.7, y: 0.94, z: 0.85, yaw: 0, role: 'FL' },
        { x: 2.9, y: 0.94, z: 0.85, yaw: 0, role: 'FR' },
        { x: 2.5, y: 0.3, z: 0.9, yaw: 0, role: 'LFE' },
      ],
    },
    theater: {
      width: 6.0,
      depth: 5.2,
      height: 3.0,
      surface: 'living',
      listener: { x: 3.0, y: 1.1, z: 2.9 },
      slots: [
        { x: 1.1, y: 0.94, z: 0.9, yaw: 0, role: 'FL' },
        { x: 4.9, y: 0.94, z: 0.9, yaw: 0, role: 'FR' },
        { x: 3.0, y: 0.56, z: 0.65, yaw: 0, role: 'FC' },
        { x: 0.85, y: 0.96, z: 3.15, yaw: 0, role: 'SL' },
        { x: 5.15, y: 0.96, z: 3.15, yaw: 0, role: 'SR' },
        { x: 4.25, y: 0.3, z: 1.3, yaw: 0, role: 'LFE' },
      ],
    },
    hybrid: {
      width: 5.6,
      depth: 4.8,
      height: 2.8,
      surface: 'living',
      listener: { x: 2.8, y: 1.15, z: 2.75 },
      slots: [
        { x: 2.8, y: 0.56, z: 0.65, yaw: 0, role: 'soundbar' },
        { x: 0.85, y: 0.96, z: 3.3, yaw: 0, role: 'SL' },
        { x: 4.75, y: 0.96, z: 3.3, yaw: 0, role: 'SR' },
        { x: 4.1, y: 0.3, z: 1.15, yaw: 0, role: 'LFE' },
      ],
    },
    multiroom: {
      width: 7.4,
      depth: 6.0,
      height: 3.0,
      surface: 'bedroom',
      listener: { x: 3.7, y: 1.2, z: 3.0 },
      slots: [
        { x: 1.6, y: 0.92, z: 1.2, yaw: 0, role: 'zone' },
        { x: 5.8, y: 0.92, z: 1.2, yaw: 0, role: 'zone' },
        { x: 1.6, y: 0.92, z: 4.7, yaw: 0, role: 'zone' },
        { x: 5.8, y: 0.92, z: 4.7, yaw: 0, role: 'zone' },
      ],
    },
  };
  const cfg = specs[tpl];
  const outputs = available.filter((d) => d.outputs > 0 && d.transport !== 'virtual');
  const pool: Member[] = [...members];
  for (const dev of outputs) {
    if (pool.length >= cfg.slots.length) break;
    if (!pool.some((m) => m.id === dev.id)) {
      pool.push(createMember(dev.id, dev.latency, pool.length));
    }
  }
  const chosen = pool.slice(0, Math.max(members.length, cfg.slots.length));
  const nextMembers = chosen.map((item, idx) => {
    const slot = cfg.slots[idx % cfg.slots.length]!;
    return {
      ...item,
      x: slot.x,
      y: slot.y,
      z: slot.z,
      yaw: slot.yaw,
      role: slot.role,
      measured: undefined,
    };
  });
  return {
    scene: {
      width: cfg.width,
      depth: cfg.depth,
      height: cfg.height,
      surface: cfg.surface,
      listener: cfg.listener,
      auto: true,
    },
    members: nextMembers,
  };
}

export function BlueprintFallback({
  scene,
  members,
  nameOf,
  focus,
  onSelect,
  onTest,
}: {
  readonly scene: SpatialRoomScene;
  readonly members: readonly Member[];
  readonly nameOf: (id: string) => string;
  readonly focus: string;
  readonly onSelect: (id: string) => void;
  readonly onTest: (id: string) => void;
}) {
  const { theme } = useKgxUi();
  const t = useTranslation();
  const W = 540;
  const H = 310;
  return (
    <Box
      onPointerDownEvent={(e) => {
        const pxX = ((e.clientX - e.rect.left) / Math.max(1, e.rect.width)) * W;
        const pxY = ((e.clientY - e.rect.top) / Math.max(1, e.rect.height)) * H;
        const hit = members.find((m) => {
          const mx = 40 + (m.x / Math.max(1, scene.width)) * (W - 80);
          const my = 32 + (m.z / Math.max(1, scene.depth)) * (H - 64);
          return Math.hypot(mx - pxX, my - pxY) < 24;
        });
        if (hit) {
          onSelect(hit.id);
          onTest(hit.id);
        }
      }}
      style={{
        layout: { width: pct(100), overflow: 'hidden' },
        corners: corners(16, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surfaceSecondary')),
        border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      <Canvas
        width={W}
        height={H}
        aria-label={t('audioCenter')}
        onDraw={(ctx) => {
          const surface = resolveColorToCss(colorToken('surfaceSecondary'), theme);
          const ink = resolveColorToCss(colorToken('textPrimary'), theme);
          const muted = resolveColorToCss(colorToken('textSecondary'), theme);
          const border = resolveColorToCss(colorToken('border'), theme);
          const accent = resolveColorToCss(colorToken('accent'), theme);
          ctx.fillStyle = surface;
          ctx.fillRect(0, 0, W, H);
          ctx.strokeStyle = border;
          ctx.strokeRect(40, 32, W - 80, H - 64);
          const lx = 40 + (scene.listener.x / Math.max(1, scene.width)) * (W - 80);
          const ly = 32 + (scene.listener.z / Math.max(1, scene.depth)) * (H - 64);
          ctx.strokeStyle = accent;
          ctx.beginPath();
          ctx.arc(lx, ly, 16, 0, Math.PI * 2);
          ctx.stroke();
          for (const m of members) {
            const mx = 40 + (m.x / Math.max(1, scene.width)) * (W - 80);
            const my = 32 + (m.z / Math.max(1, scene.depth)) * (H - 64);
            ctx.fillStyle = m.id === focus ? accent : muted;
            ctx.beginPath();
            ctx.arc(mx, my, 10, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = ink;
            ctx.font = '600 11px system-ui, sans-serif';
            ctx.fillText(nameOf(m.id), mx + 14, my + 4);
          }
        }}
      />
    </Box>
  );
}

const SURFACES = ['studio', 'living', 'bedroom'] as const;

export function RoomGeometryControls({
  scene,
  active,
  activeName,
  onTemplate,
  onScene,
  onMember,
}: {
  readonly scene: SpatialRoomScene;
  readonly active?: Member;
  readonly activeName: string;
  readonly onTemplate: (tpl: RoomTemplate) => void;
  readonly onScene: (patch: Partial<SpatialRoomScene>) => void;
  readonly onMember: (id: string, patch: Partial<Member>) => void;
}) {
  const t = useTranslation();
  const localize = useLocalize();
  const locale = useSystemTimeLocale();

  const surfaceLabel = (key: string) =>
    key === 'studio' ? t('audioTreated') : key === 'living' ? t('audioLiving') : t('audioBed');

  return (
    <>
      <Section header={t('audioRoom')}>
        <Row gapPx={6} wrap>
          {(
            [
              ['desktop', 'audioTplDesk'],
              ['theater', 'audioTplTheater'],
              ['hybrid', 'audioTplHybrid'],
              ['multiroom', 'audioTplMultiRoom'],
            ] as const
          ).map(([tpl, key]) => (
            <Button key={tpl} size="sm" onClick={() => onTemplate(tpl)}>
              {t(key)}
            </Button>
          ))}
        </Row>
        <Toggle
          label={t('audioAuto')}
          isOn={scene.auto}
          onIsOnChange={(auto) => onScene({ auto })}
        />
        <Slider
          label={`${t('audioWidth')} · ${lengthLabel(locale, scene.width)}`}
          min={20}
          max={120}
          value={Math.round(scene.width * 10)}
          onChange={(v) => onScene({ width: v / 10 })}
        />
        <Slider
          label={`${t('audioDepth')} · ${lengthLabel(locale, scene.depth)}`}
          min={20}
          max={120}
          value={Math.round(scene.depth * 10)}
          onChange={(v) => onScene({ depth: v / 10 })}
        />
        <Slider
          label={`${t('audioHeight')} · ${lengthLabel(locale, scene.height)}`}
          min={20}
          max={50}
          value={Math.round(scene.height * 10)}
          onChange={(v) => onScene({ height: v / 10 })}
        />
        <Choice
          label={t('audioSurface')}
          value={scene.surface}
          items={SURFACES}
          name={surfaceLabel}
          select={(surface) => onScene({ surface: surface as SpatialRoomScene['surface'] })}
        />
      </Section>

      {active && (
        <Section header={localize(activeName)}>
          <Slider
            label={`X · ${lengthLabel(locale, active.x)}`}
            min={2}
            max={Math.round(scene.width * 10) - 2}
            value={Math.round(clamp(active.x, 0.2, scene.width - 0.2) * 10)}
            onChange={(v) => onMember(active.id, { x: v / 10 })}
          />
          <Slider
            label={`Z · ${lengthLabel(locale, active.z)}`}
            min={2}
            max={Math.round(scene.depth * 10) - 2}
            value={Math.round(clamp(active.z, 0.2, scene.depth - 0.2) * 10)}
            onChange={(v) => onMember(active.id, { z: v / 10 })}
          />
          <Slider
            label={`${t('audioHeight')} · ${lengthLabel(locale, active.y)}`}
            min={2}
            max={Math.round(scene.height * 10)}
            value={Math.round(active.y * 10)}
            onChange={(v) => onMember(active.id, { y: v / 10 })}
          />
          <Slider
            label={`${t('audioYaw')} · ${Math.round(active.yaw)}°`}
            min={-180}
            max={180}
            value={Math.round(active.yaw)}
            onChange={(yaw) => onMember(active.id, { yaw })}
          />
        </Section>
      )}
    </>
  );
}
