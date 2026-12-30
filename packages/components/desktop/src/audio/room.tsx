/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import * as THREE from 'three';
import {
  ThreeCanvas,
  type CanvasHandle,
  type OrbitRig,
  type ThreeFrameContext,
  type ThreeSceneContext,
  type ThreeTapEvent,
} from '@kgx/canvas';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { Box, Button, Pressable, Row, Section, Text, useKgxUi } from '@kgx/ui';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { useSystemTimeLocale } from '../locale/system.js';
import {
  applyRoomTemplate,
  BlueprintFallback,
  RoomGeometryControls,
  type RoomTemplate,
} from './stage-controls.js';
import {
  getStageCameraPreset,
  inferSpeakerForm,
  memberToStagePosition,
  stageVariantOf,
  type StageCameraPresetId,
} from './stage-layout.js';
import { deriveStagePalette } from './stage-palette.js';
import {
  buildStudioLightingGroup,
  buildStudioRoom,
  type StudioRoomElements,
} from './stage-room.js';
import { SpeakerAssetPool, type SpeakerRigHandle } from './stage-speakers.js';
import { lengthLabel, type Member, type SpatialRoomScene } from './sync.js';
import type { StudioProps } from './mixer.js';
import type { Profile } from './studio.js';

interface BuiltStage {
  readonly lights: THREE.Group;
  readonly pool: SpeakerAssetPool;
  readonly room: StudioRoomElements;
  readonly speakers: Map<string, SpeakerRigHandle>;
  readonly hitMeshes: THREE.Object3D[];
}

export function Room({ p, studio, low }: { p: Profile; low: boolean } & StudioProps) {
  const t = useTranslation(),
    localize = useLocalize(),
    locale = useSystemTimeLocale();
  const { theme, viewport } = useKgxUi();
  const compact = low || viewport.reducedMotion;
  const palette = React.useMemo(() => deriveStagePalette(theme), [theme]);

  const [cameraPreset, setCameraPreset] = React.useState<StageCameraPresetId>('perspective');
  const [focus, select] = React.useState(p.master || p.members[0]?.id || '');
  const [pulseActive, setPulseActive] = React.useState(false);

  const handleRef = React.useRef<CanvasHandle | null>(null);
  const sceneCtxRef = React.useRef<ThreeSceneContext | null>(null);
  const builtRef = React.useRef<BuiltStage | null>(null);
  const pulseEndMsRef = React.useRef(0);
  const pulseIdRef = React.useRef<string | null>(null);
  const lastTapRef = React.useRef({ id: '', time: 0 });

  const scene = p.scene;
  const members = p.members;
  const active = members.find((m) => m.id === focus) ?? members[0];
  const devices = studio.all();
  const deviceById = React.useMemo(() => new Map(devices.map((d) => [d.id, d])), [devices]);
  const nameOf = React.useCallback(
    (id: string) => localize(deviceById.get(id)?.name ?? id),
    [deviceById, localize],
  );
  const variant = stageVariantOf(members);
  const stereo = variant === 'stereo';
  const hasHeight = members.some((m) => m.role === 'TFL' || m.role === 'TFR');

  const stageSignature = React.useMemo(() => {
    const list = members.map((m) => {
      const dev = deviceById.get(m.id);
      const form = inferSpeakerForm(m.role, dev?.category, dev?.name ?? m.id);
      return `${m.id}:${form}`;
    });
    return `${palette.signature}|${variant}|${list.join(',')}`;
  }, [deviceById, members, palette.signature, variant]);
  const stageSignatureRef = React.useRef(stageSignature);
  stageSignatureRef.current = stageSignature;

  const sceneRef = React.useRef(scene);
  sceneRef.current = scene;
  const membersRef = React.useRef(members);
  membersRef.current = members;

  const aligned = React.useMemo(() => studio.sync.align(members, scene), [members, scene, studio]);
  const alignedRef = React.useRef(aligned);
  alignedRef.current = aligned;

  const syncVisualsAndPositions = React.useCallback(() => {
    const built = builtRef.current;
    if (!built) return;
    const curScene = sceneRef.current;
    for (const m of membersRef.current) {
      const rig = built.speakers.get(m.id);
      if (!rig) continue;
      const pos = memberToStagePosition(m, curScene, rig.form);
      rig.setPlacement(pos, built.room.listenerTarget, m.yaw);
      const tel = studio.sync.telemetry(m.id);
      const accent =
        m.id === active?.id
          ? 'primary'
          : tel.lock === 'warning'
            ? 'critical'
            : tel.lock === 'adapting'
              ? 'warning'
              : 'success';
      rig.setVisualState({
        selected: m.id === active?.id,
        active: true,
        assigned: true,
        accent,
      });
    }
    handleRef.current?.invalidate();
  }, [active?.id, studio]);

  const rebuildStage = React.useCallback(
    (ctx: ThreeSceneContext) => {
      if (builtRef.current) {
        const old = builtRef.current;
        for (const rig of old.speakers.values()) {
          ctx.scene.remove(rig.group);
          rig.disposeInstance();
        }
        ctx.scene.remove(old.room.root);
        ctx.scene.remove(old.lights);
        old.room.dispose();
        old.pool.dispose();
        builtRef.current = null;
      }

      const lights = buildStudioLightingGroup(palette);
      ctx.scene.add(lights);

      const pool = new SpeakerAssetPool(palette);
      const curScene = sceneRef.current;
      const curMembers = membersRef.current;
      const stereoPos:
        | readonly [readonly [number, number, number], readonly [number, number, number]]
        | undefined =
        variant === 'stereo' && curMembers.length >= 2
          ? [
              memberToStagePosition(curMembers[0]!, curScene, 'monitor'),
              memberToStagePosition(curMembers[1]!, curScene, 'monitor'),
            ]
          : undefined;
      const room = buildStudioRoom(palette, { variant, stereoPositions: stereoPos });
      ctx.scene.add(room.root);

      const speakers = new Map<string, SpeakerRigHandle>();
      const hitMeshes: THREE.Object3D[] = [];
      for (const m of curMembers) {
        const dev = deviceById.get(m.id);
        const form = inferSpeakerForm(m.role, dev?.category, dev?.name ?? m.id);
        const pos = memberToStagePosition(m, curScene, form);
        const rig = pool.createSpeaker(m.id, form, pos, room.listenerTarget, m.yaw);
        ctx.scene.add(rig.group);
        speakers.set(m.id, rig);
        hitMeshes.push(rig.hitMesh);
      }

      builtRef.current = { lights, pool, room, speakers, hitMeshes };
      syncVisualsAndPositions();
    },
    [deviceById, palette, syncVisualsAndPositions, variant],
  );

  const rebuildRef = React.useRef(rebuildStage);
  rebuildRef.current = rebuildStage;
  const lastBuiltSigRef = React.useRef<string | null>(null);

  React.useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || lastBuiltSigRef.current === stageSignature) return;
    lastBuiltSigRef.current = stageSignature;
    rebuildRef.current(ctx);
  }, [stageSignature]);

  React.useEffect(() => {
    syncVisualsAndPositions();
  }, [members, scene, syncVisualsAndPositions]);

  React.useEffect(() => {
    const orbit: OrbitRig | null | undefined = sceneCtxRef.current?.orbit;
    if (!orbit) return;
    orbit.setPreset(getStageCameraPreset(cameraPreset, stereo, hasHeight), compact);
    handleRef.current?.invalidate();
  }, [cameraPreset, compact, hasHeight, stereo]);

  const initialOrbit = React.useMemo(
    () => ({
      ...getStageCameraPreset('perspective', stereo, hasHeight),
      minRadius: 2.2,
      maxRadius: 9.8,
      damping: compact ? 100 : 10,
    }),
    [],
  );

  const triggerTest = React.useCallback(
    (id: string) => {
      const target = alignedRef.current.filter((m) => m.id === id);
      if (target.length) studio.play(studio.audio.test(target, 'pink'));
      if (!compact) {
        pulseIdRef.current = id;
        pulseEndMsRef.current = performance.now() + 1450;
        setPulseActive(true);
        handleRef.current?.invalidate();
      }
    },
    [compact, studio],
  );

  const handleSceneReady = React.useCallback((ctx: ThreeSceneContext) => {
    sceneCtxRef.current = ctx;
    lastBuiltSigRef.current = stageSignatureRef.current;
    rebuildRef.current(ctx);
    return () => {
      if (builtRef.current) {
        for (const rig of builtRef.current.speakers.values()) rig.disposeInstance();
        builtRef.current.room.dispose();
        builtRef.current.pool.dispose();
        builtRef.current = null;
      }
      lastBuiltSigRef.current = null;
      sceneCtxRef.current = null;
    };
  }, []);

  const handleFrame = React.useCallback(
    (ctx: ThreeFrameContext) => {
      const built = builtRef.current;
      if (!built) return;
      const now = performance.now();
      const pulsingId = pulseIdRef.current;
      if (pulsingId && now < pulseEndMsRef.current) {
        const remaining = (pulseEndMsRef.current - now) / 1450;
        const phase = ((1 - remaining) * 3.2) % 1;
        const excursion = Math.abs(Math.sin(ctx.timeSec * 28)) * remaining;
        for (const [id, rig] of built.speakers) {
          rig.setAcousticExcursion(id === pulsingId ? excursion : 0, id === pulsingId ? phase : 0);
        }
        ctx.invalidate();
      } else if (pulsingId) {
        for (const rig of built.speakers.values()) rig.setAcousticExcursion(0, 0);
        pulseIdRef.current = null;
        setPulseActive(false);
      } else {
        const phase = (ctx.timeSec * 1.45) % 1;
        for (const [id, rig] of built.speakers) {
          const lvl = studio.audio.level(id).rms;
          rig.setAcousticExcursion(lvl > 0.02 ? Math.min(1, lvl * 2.2) : 0, lvl > 0.02 ? phase : 0);
        }
      }
    },
    [studio.audio],
  );

  const handleTap = React.useCallback(
    (tap: ThreeTapEvent) => {
      const built = builtRef.current;
      if (!built) return;
      const hits = tap.raycaster.intersectObjects(built.hitMeshes, false);
      const picked = hits[0]?.object.userData.pickId;
      if (typeof picked !== 'string') return;
      select(picked);
      const now = Date.now();
      if (lastTapRef.current.id === picked && now - lastTapRef.current.time < 340) {
        triggerTest(picked);
      }
      lastTapRef.current = { id: picked, time: now };
    },
    [triggerTest],
  );

  const editScene = (patch: Partial<SpatialRoomScene>) =>
    studio.change(p.id, { scene: { ...scene, ...patch } });
  const editMember = (id: string, patch: Partial<Member>) => {
    const next = members.map((m) => (m.id === id ? { ...m, ...patch, measured: undefined } : m));
    studio.editMembers(p, next);
  };
  const applyTemplate = (tpl: RoomTemplate) => {
    const applied = applyRoomTemplate(tpl, members, devices);
    studio.change(p.id, {
      members: applied.members,
      scene: { ...scene, ...applied.scene },
    });
  };

  const activeAligned = aligned.find((m) => m.id === active?.id);
  const activeDelay = activeAligned?.delay ?? 0;
  const activeDist = activeAligned?.distance ?? 0;
  const activeDev = active ? deviceById.get(active.id) : undefined;
  const activeProto =
    activeDev?.transport === 'airplay'
      ? t('castAir')
      : activeDev?.transport === 'cast'
        ? t('castGoogle')
        : activeDev?.transport === 'bt'
          ? 'BT'
          : t('audioWire');

  const presets: readonly { readonly id: StageCameraPresetId; readonly label: string }[] = [
    { id: 'perspective', label: t('audioView') },
    { id: 'top', label: t('audioTop') },
    { id: 'front', label: t('audioStageFront') },
    { id: 'pov', label: t('audioPov') },
  ];

  return (
    <>
      <Section header={t('audioCenter')}>
        {compact ? (
          <BlueprintFallback
            scene={scene}
            members={members}
            nameOf={nameOf}
            focus={active?.id ?? ''}
            onSelect={select}
            onTest={triggerTest}
          />
        ) : (
          <Box
            role="group"
            ariaLabel={t('audioCenter')}
            style={{
              layout: {
                position: 'relative',
                width: pct(100),
                height: px(320),
                overflow: 'hidden',
              },
              material: new SolidMaterial(colorToken('surfaceSecondary')),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              corners: corners(16, 'superellipse', 1.4),
            }}
          >
            <ThreeCanvas
              ariaLabel={t('audioCenter')}
              handleRef={handleRef}
              fov={37}
              clearColor={palette.clearColor}
              clearAlpha={1}
              dpr={[1, 2]}
              maxBackingPixels={1_250_000}
              frameloop={pulseActive ? 'always' : 'demand'}
              maxFps={60}
              orbit={initialOrbit}
              onSceneReady={handleSceneReady}
              onFrame={handleFrame}
              onTap={handleTap}
            />

            <Box
              ariaHidden
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(12), top: px(10) },
                  padding: insets(4, 10),
                },
                pointerEvents: 'none',
                material: new SolidMaterial(colorToken('surfaceElevated', 0.88)),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                corners: corners(10, 'round'),
              }}
            >
              <Text size={11} weight={600}>
                {`${t('audioCenter')} · ${members.length}`}
              </Text>
            </Box>

            <Row
              gapPx={4}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { right: px(10), top: px(10) },
                  padding: insets(3),
                },
                material: new SolidMaterial(colorToken('surfaceElevated', 0.88)),
                border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                corners: corners(10, 'round'),
              }}
            >
              {presets.map((item) => {
                const on = cameraPreset === item.id;
                return (
                  <Pressable
                    key={item.id}
                    ariaLabel={item.label}
                    ariaPressed={on}
                    onActivate={() => setCameraPreset(item.id)}
                    style={{
                      layout: { padding: insets(3, 8) },
                      corners: corners(7, 'round'),
                      material: new SolidMaterial(
                        on ? colorToken('selectionHighlight') : transparentColor,
                      ),
                    }}
                  >
                    <Text size={10.5} weight={600} tone={on ? 'primary' : 'secondary'}>
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </Row>

            <Row
              justify="between"
              align="center"
              gapPx={8}
              style={{
                layout: {
                  position: 'absolute',
                  inset: { left: px(12), right: px(12), bottom: px(10) },
                },
              }}
            >
              {active && (
                <Box
                  style={{
                    layout: { padding: insets(4, 10) },
                    pointerEvents: 'none',
                    material: new SolidMaterial(colorToken('surfaceElevated', 0.88)),
                    border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
                    corners: corners(9, 'round'),
                  }}
                >
                  <Text size={11} tone="secondary">
                    {`${nameOf(active.id)} · ${activeProto} · ${lengthLabel(
                      locale,
                      activeDist,
                    )} · ${t('audioMs', { n: activeDelay.toFixed(1) })}`}
                  </Text>
                </Box>
              )}
              <Row align="center" gapPx={6}>
                {active && (
                  <Button size="sm" onClick={() => triggerTest(active.id)}>
                    {t('audioTest')}
                  </Button>
                )}
              </Row>
            </Row>
          </Box>
        )}
        <Text tone="secondary" size={11.5}>
          {t('audioStageTap')}
        </Text>
      </Section>

      <RoomGeometryControls
        scene={scene}
        active={active}
        activeName={active ? nameOf(active.id) : ''}
        onTemplate={applyTemplate}
        onScene={editScene}
        onMember={editMember}
      />
    </>
  );
}
