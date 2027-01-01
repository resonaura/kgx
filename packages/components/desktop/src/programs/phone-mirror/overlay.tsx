/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  pct,
  px,
  SolidMaterial,
  transparentColor,
} from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  LabeledContent,
  Picker,
  Pressable,
  Row,
  Slider,
  Stack,
  Text,
  useKgxUi,
  WindowControls,
  type SemanticIconName,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useWindowMaterial } from '../../view/material.js';
import type { ProgramWindow } from '../host.js';
import { AppSwitcherGlyph, HomeGridGlyph, TOP_REVEAL } from './aura.js';
import type { PhoneMirrorSession } from './session.js';
import {
  MIRROR_TRANSPORTS,
  TRANSPORT_LABELS,
  type MirrorState,
  type MirrorTransportMode,
} from './types.js';

const REVEAL_EASE = [0.22, 1, 0.36, 1] as const;
const RETRACT_EASE = [0.32, 0.72, 0, 1] as const;

function useSheetPresence(open: boolean, reduced: boolean, exitMs: number) {
  const [mounted, setMounted] = React.useState(open);
  const [closing, setClosing] = React.useState(false);
  React.useEffect(() => {
    if (open) {
      setMounted(true);
      setClosing(false);
      return undefined;
    }
    if (!mounted) return undefined;
    if (reduced || exitMs <= 0) {
      setMounted(false);
      setClosing(false);
      return undefined;
    }
    setClosing(true);
    const timer = setTimeout(() => { setMounted(false); setClosing(false); }, exitMs);
    return () => clearTimeout(timer);
  }, [open, mounted, reduced, exitMs]);
  return { mounted, closing };
}

function BarIconBtn({
  label,
  active = false,
  disabled = false,
  onPress,
  children,
}: {
  readonly label: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={disabled}
      onActivate={onPress}
      style={{
        layout: {
          width: px(28),
          height: px(24),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        },
        corners: corners(7, 'round'),
        material: new SolidMaterial(
          active ? colorToken('textPrimary', 0.14) : transparentColor,
        ),
        opacity: disabled ? 0.32 : 0.88,
        transitionMs: 140,
        states: {
          hover: {
            material: new SolidMaterial(colorToken('textPrimary', 0.12)),
            opacity: disabled ? 0.32 : 1,
          },
          pressed: {
            material: new SolidMaterial(colorToken('textPrimary', 0.2)),
          },
        },
      }}
    >
      {children}
    </Pressable>
  );
}

/**
 * Minimalist macOS-authentic reveal header bar that glides out above the phone bezel when
 * hovering near the top edge: Traffic lights (green disabled) on left; Home Grid & App Switcher
 * (plus quiet More button on Linux) on right.
 */
export function RevealTopBar({
  window,
  session,
  state,
  visible,
  settingsOpen,
}: {
  readonly window: ProgramWindow;
  readonly session: PhoneMirrorSession;
  readonly state: MirrorState;
  readonly visible: boolean;
  readonly settingsOpen: boolean;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const streaming = state.phase === 'streaming';
  const reduced = viewport.reducedMotion;
  const iconTone = colorToken('textPrimary', 0.85);

  return (
    <Box
      dataKind="phone-mirror-titlebar"
      onPointerEnter={() => session.setHoveredTop(true)}
      onPointerLeave={() => session.setHoveredTop(false)}
      motion={{
        initial: { opacity: 0, y: 8, scale: 0.98, blur: reduced ? 0 : 4 },
        animate: visible
          ? { opacity: 1, y: 0, scale: 1, blur: 0 }
          : { opacity: 0, y: 8, scale: 0.98, blur: reduced ? 0 : 4 },
        durationMs: reduced ? 0 : visible ? 240 : 170,
        delayMs: reduced || !visible ? 0 : 25,
        ease: visible ? REVEAL_EASE : RETRACT_EASE,
      }}
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(0), left: px(0), right: px(0) },
          height: px(TOP_REVEAL),
          padding: insets(0, 14),
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          zIndex: 10,
        },
        pointerEvents: visible ? 'auto' : 'none',
      }}
    >
      <Row gapPx={8} align="center">
        {window.controls && (
          <WindowControls
            active={window.controls.active}
            onClose={window.controls.onClose}
            onMinimize={window.controls.onMinimize}
          />
        )}
      </Row>

      <Row gapPx={6} align="center">
        <BarIconBtn
          label={`${t('mirrorHome')} (⌘1)`}
          disabled={!streaming}
          onPress={() => void session.hardware('home')}
        >
          <HomeGridGlyph size={14} color={iconTone} />
        </BarIconBtn>
        <BarIconBtn
          label={`${t('mirrorSwitcher')} (⌘2)`}
          disabled={!streaming}
          onPress={() => void session.hardware('app-switcher')}
        >
          <AppSwitcherGlyph size={16} color={iconTone} />
        </BarIconBtn>
        {!state.browserMode && (
          <BarIconBtn
            label={`${t('mirrorMoreOptions')} (⌘,)`}
            active={settingsOpen}
            onPress={() => session.setSettingsOpen(!settingsOpen)}
          >
            <KgxIcon name="more-horizontal" size={15} color={iconTone} />
          </BarIconBtn>
        )}
      </Row>
    </Box>
  );
}

function SheetActionChip({
  icon,
  label,
  active = false,
  disabled = false,
  onPress,
}: {
  readonly icon: SemanticIconName;
  readonly label: string;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}): React.ReactElement {
  return (
    <Pressable
      ariaLabel={label}
      title={label}
      disabled={disabled}
      onActivate={onPress}
      style={{
        layout: {
          flexGrow: 1,
          height: px(32),
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(5),
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(
          active ? colorToken('accent', 0.22) : colorToken('textPrimary', 0.07),
        ),
        border: {
          width: 0.5,
          style: 'solid',
          color: active ? colorToken('accent', 0.48) : colorToken('borderSubtle'),
        },
        opacity: disabled ? 0.38 : 1,
        transitionMs: 140,
        states: {
          hover: {
            material: new SolidMaterial(
              active ? colorToken('accent', 0.3) : colorToken('textPrimary', 0.12),
            ),
          },
        },
      }}
    >
      <KgxIcon
        name={icon}
        size={14}
        color={active ? colorToken('accent') : colorToken('textPrimary')}
      />
    </Pressable>
  );
}

/** Smoothly animated Vibrancy sheet for transport, audio, hardware actions, and diagnostics. */
export function MirrorSettingsSheet({
  open,
  session,
  state,
}: {
  readonly open: boolean;
  readonly session: PhoneMirrorSession;
  readonly state: MirrorState;
}): React.ReactElement | null {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const vibrancy = useWindowMaterial('vibrancy');
  const reduced = viewport.reducedMotion;
  const { mounted, closing } = useSheetPresence(open, reduced, 185);
  const requestClose = (): void => session.setSettingsOpen(false);

  if (!mounted) return null;

  const streaming = state.phase === 'streaming';

  return (
    <Box
      role="dialog"
      ariaLabel={t('mirrorConnectionTitle')}
      dataKind="phone-mirror-settings"
      style={{
        layout: {
          position: 'absolute',
          inset: insets(0),
          zIndex: 25,
          display: 'flex',
          direction: 'column',
          justifyContent: 'end',
          padding: insets(14, 10, 10, 10),
        },
      }}
    >
      {/* Dimmed backdrop — click outside to dismiss */}
      <Box
        motion={{
          initial: { opacity: 0 },
          animate: { opacity: closing ? 0 : 1 },
          durationMs: reduced ? 0 : closing ? 160 : 200,
          ease: closing ? RETRACT_EASE : REVEAL_EASE,
        }}
        style={{
          layout: { position: 'absolute', inset: insets(0), zIndex: 0 },
          material: new SolidMaterial(colorToken('shadow', 0.48)),
        }}
      >
        <Pressable
          ariaLabel={t('Close')}
          onActivate={requestClose}
          style={{
            layout: { width: pct(100), height: pct(100) },
            material: new SolidMaterial(transparentColor),
          }}
        />
      </Box>

      {/* Frosted Vibrancy panel sliding up with subtle motion blur */}
      <Box
        motion={{
          initial: reduced ? { opacity: 0 } : { opacity: 0, y: 20, scale: 0.96, blur: 6 },
          animate: closing
            ? reduced
              ? { opacity: 0 }
              : { opacity: 0, y: 16, scale: 0.96, blur: 4 }
            : { opacity: 1, y: 0, scale: 1, blur: 0 },
          durationMs: reduced ? 0 : closing ? 175 : 240,
          ease: closing ? RETRACT_EASE : REVEAL_EASE,
          originX: 0.5,
          originY: 0.85,
        }}
        style={{
          layout: {
            position: 'relative',
            zIndex: 1,
            width: pct(100),
            maxHeight: pct(88),
            padding: insets(14),
            overflow: 'auto',
          },
          corners: corners(26, 'superellipse', 1.5),
          material: vibrancy,
          glassRim: reduced ? false : { preset: 'card', radiusPx: 26, opacity: 1 },
          border: { width: 0.5, style: 'solid', color: colorToken('materialEdge') },
          shadows: [{ offsetX: 0, offsetY: 16, blurRadius: 40, color: colorToken('shadow', 0.4) }],
        }}
      >
        <Stack gapPx={12}>
          <Row justify="between" align="center">
            <Text size={14} weight={700}>
              {t('mirrorConnectionTitle')}
            </Text>
            <Pressable
              ariaLabel={t('Close')}
              onActivate={requestClose}
              style={{
                layout: {
                  width: px(24),
                  height: px(24),
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                },
                corners: corners(12, 'round'),
                material: new SolidMaterial(colorToken('textPrimary', 0.08)),
                transitionMs: 120,
                states: { hover: { material: new SolidMaterial(colorToken('textPrimary', 0.14)) } },
              }}
            >
              <KgxIcon name="close" size={12.5} color={colorToken('textPrimary')} />
            </Pressable>
          </Row>

          {/* Compact quick controls row (Mute, Lock/Wake, Rotate) */}
          <Row gapPx={8}>
            <SheetActionChip
              icon={state.audioMuted ? 'volume-x' : 'volume-2'}
              label={state.audioMuted ? t('mirrorUnmute') : t('mirrorMute')}
              active={state.audioMuted}
              onPress={() => void session.toggleMute()}
            />
            <SheetActionChip
              icon="lock"
              label={t('mirrorLockWake')}
              disabled={!streaming}
              onPress={() => void session.hardware('lock')}
            />
            <SheetActionChip
              icon="refresh"
              label={t('mirrorRotate')}
              disabled={!streaming}
              onPress={() => void session.toggleOrientation()}
            />
          </Row>

          <Picker<MirrorTransportMode>
            label={t('mirrorTransport')}
            selection={state.requestedMode}
            options={MIRROR_TRANSPORTS.map((mode) => ({
              value: mode,
              label: TRANSPORT_LABELS[mode],
            }))}
            onSelectionChange={(mode) => void session.setTransport(mode)}
          />

          <Slider
            label={t('mirrorAudio')}
            min={0}
            max={100}
            value={state.audioMuted ? 0 : Math.round(state.audioVolume * 100)}
            onChange={(v) => void session.setVolume(v / 100)}
          />

          <Box
            style={{
              layout: { width: pct(100), padding: insets(10, 12) },
              corners: corners(14, 'superellipse', 1.4),
              material: new SolidMaterial(colorToken('textPrimary', 0.05)),
            }}
          >
            <Stack gapPx={6}>
              <LabeledContent label={t('mirrorDecoder')}>
                <Text size={11.5} tone="secondary">
                  {state.hwDecoder}
                </Text>
              </LabeledContent>
              <LabeledContent label={t('mirrorAudioStream')}>
                <Text size={11.5} tone="secondary">
                  {state.audioSink}
                </Text>
              </LabeledContent>
              <LabeledContent label={t('mirrorAirPlayReceiver')}>
                <Text size={11.5} tone="secondary">
                  {`${state.airplayName} (:${state.airplayPort})`}
                </Text>
              </LabeledContent>
              <LabeledContent label={t('mirrorBleHid')}>
                <Text size={11.5} tone="secondary">
                  {state.bleHidConnected
                    ? t('mirrorBleConnected')
                    : state.bleHidAdvertising
                      ? t('mirrorBleAdvertising')
                      : t('mirrorBleIdle')}
                </Text>
              </LabeledContent>
              {state.esp32Detected && (
                <LabeledContent label="ESP32-S3">
                  <Text size={11.5} tone="secondary">
                    {state.esp32Detected}
                  </Text>
                </LabeledContent>
              )}
            </Stack>
          </Box>

          <Row gapPx={8} justify="between" style={{ layout: { padding: insets(2, 0, 0, 0) } }}>
            <Button size="sm" onPress={() => void session.scan()}>
              {t('mirrorRefresh')}
            </Button>
            {streaming ? (
              <Button
                size="sm"
                onPress={() => {
                  void session.disconnect();
                  requestClose();
                }}
              >
                {t('mirrorDisconnectBtn')}
              </Button>
            ) : (
              <Button
                size="sm"
                variant="primary"
                onPress={() => {
                  void session.connect();
                  requestClose();
                }}
              >
                {t('mirrorConnectBtn')}
              </Button>
            )}
          </Row>
        </Stack>
      </Box>
    </Box>
  );
}
