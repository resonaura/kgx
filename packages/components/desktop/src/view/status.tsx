/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { MirrorSymbol, MirrorPanel, SoundRoutes, useCast } from '../cast/panels.js';
import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import {
  BatteryIcon,
  BatteryPanel,
  BluetoothPanel,
  ControlCenterIcon,
  FocusPanel,
  InputBadge,
  InputPanel,
  MenuBar,
  NotificationCenter,
  PrivacyDot,
  SoundPanel,
  VolumeIcon,
  type BarStatus,
  type BatteryState,
  type MenuBarOpenOptions,
} from '@kgx/shell';
import { Box, KgxIcon, Text, Row, Stack, Toggle } from '@kgx/ui';
import { FOCUS_MODES, INITIAL_FOCUS_STATE, type FocusPort } from '../continuity/types.js';
import { BarClock } from '../controls/clock.js';
import { useMediaPrivacyStatus } from '../privacy/indicators.js';
import { NotificationCenterWidgets } from '../widgets/view/nc-stack.js';
import { TahoeControlCenter } from '../controls/panel.js';
import { CONTROL_BY_ID } from '../controls/catalog.js';
import { NetworkGlyph, NetworkPanel } from '../wireless/panel.js';
import { openSettings, runControlAction } from '../controls/actions.js';
import { useApps, usePort, useShell, useShellSelector } from './context.js';
import { useShortcutsStatus } from '../programs/shortcuts/shell/status.js';

function ConnectedBluetoothPanel({
  diagnostic = false,
  onSettings,
}: {
  readonly diagnostic?: boolean;
  readonly onSettings?: () => void;
}) {
  const { bluetooth } = useShell().ports;
  const state = usePort(bluetooth);
  return (
    <BluetoothPanel
      state={state}
      diagnostic={diagnostic}
      onToggle={bluetooth.enable}
      onSelect={({ id, connected }) => bluetooth.connect(id, !connected)}
      onSettings={onSettings}
    />
  );
}

function ConnectedNotificationCenter({ show }: { readonly show: (id: string | null) => void }) {
  const shell = useShell();
  const { notifications: port, widgets } = shell.ports;
  const notifications = usePort(port);
  const apps = useApps();
  const list = notifications.map((n) => ({ ...n, icon: n.icon ?? apps.of(n.appId).icon }));
  return (
    <NotificationCenter
      notifications={list}
      widgets={widgets ? <NotificationCenterWidgets hideEditButton /> : undefined}
      onOpen={(id) => {
        show(null);
        port.open(id);
      }}
      onDismiss={port.dismiss}
      onAction={(id, action) => {
        show(null);
        port.act(id, action);
      }}
      {...(port.reply ? { onReply: port.reply } : {})}
      onClear={(appId) => notifications.forEach((n) => n.appId === appId && port.dismiss(n.id))}
      onEditWidgets={
        widgets
          ? () => {
              show(null);
              shell.set({ bar: null, widgetGallery: 'notificationCenter' });
            }
          : undefined
      }
      onClose={() => show(null)}
    />
  );
}

function useFocusState(port: FocusPort | undefined) {
  const subscribe = React.useCallback(
    (onChange: () => void) => (port ? port.subscribe(onChange) : () => {}),
    [port],
  );
  const get = React.useCallback(() => (port ? port.state() : INITIAL_FOCUS_STATE), [port]);
  return React.useSyncExternalStore(subscribe, get, get);
}

function formatRecTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function useStatus(
  open: string | null,
  show: (id: string | null, options?: MenuBarOpenOptions) => void,
  surface: 'menubar' | 'lockscreen' = 'menubar',
  camera = false,
  alt = false,
): readonly BarStatus[] {
  const shell = useShell();
  const { ports } = shell;
  const quietOn = useShellSelector((state) => state.wishes.quiet);
  const menu = useShellSelector((s) => s.wishes.menu);
  const access = useShellSelector((s) => s.wishes.lock.accessibility);
  const shortcuts = useShortcutsStatus();
  const bluetooth = usePort(ports.bluetooth);
  const t = useTranslation();
  const locked = surface === 'lockscreen';
  const wifi = usePort(ports.wifi);
  const sound = usePort(ports.sound);
  const cast = useCast(ports.cast);
  const battery = usePort(ports.battery);
  const sources = usePort(ports.input);
  const input = sources.find(({ selected }) => selected) ?? sources[0];
  const focusState = useFocusState(ports.focus);
  const focusActive = ports.focus ? focusState.active && focusState.modeId !== 'off' : quietOn;
  const quiet = React.useCallback(
    (on: boolean): void => {
      if (ports.focus) ports.focus.setMode(on ? 'dnd' : 'off', on, 'yuzu');
      else shell.wish({ quiet: on });
    },
    [ports.focus, shell],
  );
  const mediaPrivacy = useMediaPrivacyStatus(open, show, locked);
  const captureState = React.useSyncExternalStore(
    shell.capture.subscribe,
    shell.capture.state,
    shell.capture.state,
  );
  const pinnedControls = React.useSyncExternalStore(
    shell.controls.subscribe,
    () => shell.controls.state().pinnedToMenuBar,
    () => shell.controls.state().pinnedToMenuBar,
  );

  return React.useMemo<readonly BarStatus[]>(() => {
    const visible = (id: keyof typeof menu.modules, active: boolean) =>
      menu.modules[id] === 'always' || (menu.modules[id] === 'active' && active) || open === id;
    /** The last row of a panel. A locked screen has no way to the settings. */
    const settings = (page: string) =>
      locked
        ? undefined
        : () => {
            show(null);
            shell.set({ bar: null });
            openSettings(shell, page);
          };
    const pinnedEntries: BarStatus[] = locked
      ? []
      : pinnedControls.flatMap((cid): BarStatus[] => {
          const def = CONTROL_BY_ID.get(cid);
          if (!def) return [];
          return [
            {
              id: `pin:${cid}`,
              label: def.label,
              symbol: <KgxIcon name={def.icon} size={15} />,
              onActivate: () => runControlAction(cid, shell, show),
            },
          ];
        });
    const stopRecItem: BarStatus | false =
      !locked && captureState.phase === 'recording'
        ? {
            id: 'stop-recording',
            label: `Stop Screen Recording (${formatRecTime(captureState.recordingElapsedMs)})`,
            symbol: (
              <Row gapPx={5} align="center">
                <Box
                  style={{
                    layout: {
                      width: px(16),
                      height: px(16),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    },
                    corners: corners(8, 'round'),
                    border: { width: 1.6, style: 'solid', color: colorToken('textPrimary') },
                  }}
                >
                  <Box
                    style={{
                      layout: { width: px(6), height: px(6) },
                      corners: corners(1.5, 'round'),
                      material: new SolidMaterial(colorToken('hueRed')),
                    }}
                  />
                </Box>
                <Text size={11.5} weight={600} style={{ typography: { tabularNums: true } }}>
                  {formatRecTime(captureState.recordingElapsedMs)}
                </Text>
              </Row>
            ),
            onActivate: () => void shell.capture.stopRecording(),
          }
        : false;
    const all: readonly (BarStatus | false)[] = [
      stopRecItem,
      ...pinnedEntries,
      !locked && shortcuts,
      camera && {
        id: 'camera',
        label: t('cameraActive'),
        symbol: <Text style={{ typography: { color: colorToken('success') } }}>●</Text>,
      },
      ...mediaPrivacy.pills,
      locked &&
        access && {
          id: 'access',
          label: t('Accessibility'),
          symbol: <KgxIcon name="user" size={16} />,
          panel: open === 'access' ? <AccessPanel /> : null,
        },
      !locked &&
        visible('focus', focusActive) && {
          id: 'focus',
          label: t('Focus'),
          symbol: <KgxIcon name="moon" size={16} />,
          panel:
            open === 'focus' ? (
              <FocusPanel
                enabled={focusActive}
                activeMode={focusActive ? (ports.focus ? focusState.modeId : 'dnd') : 'off'}
                shareStatus={ports.focus ? focusState.shareStatus : undefined}
                onToggle={quiet}
                onSelectMode={(mode) => {
                  const id = FOCUS_MODES.find((m) => m === mode) ?? 'off';
                  if (ports.focus) ports.focus.setMode(id, id !== 'off', 'yuzu');
                  else shell.wish({ quiet: id !== 'off' });
                }}
                onSettings={settings('Focus')}
              />
            ) : null,
        },
      !locked &&
        bluetooth.available &&
        visible('bluetooth', bluetooth.enabled) && {
          id: 'bluetooth',
          label: t('Bluetooth'),
          symbol: bluetooth.enabled ? (
            <KgxIcon name="bluetooth" size={16} />
          ) : (
            <Box style={{ opacity: 0.45 }}>
              <KgxIcon name="bluetooth" size={16} />
            </Box>
          ),
          panel:
            open === 'bluetooth' ? (
              <ConnectedBluetoothPanel diagnostic={alt} onSettings={settings('Bluetooth')} />
            ) : null,
        },
      !locked &&
        !!ports.cast &&
        visible('mirroring', !!cast.screen) && {
          id: 'mirroring',
          label: t('mirroring'),
          symbol: <MirrorSymbol active={!!cast.screen} />,
          panel:
            open === 'mirroring' ? (
              <MirrorPanel cast={ports.cast} settings={settings('Displays')} />
            ) : null,
        },
      !locked &&
        (sound.available || !!ports.cast) &&
        visible('sound', !sound.muted && sound.volume > 0) && {
          id: 'sound',
          label: t('Sound'),
          symbol: <VolumeIcon level={sound.muted ? 0 : sound.volume} size={18} />,
          panel:
            open === 'sound' ? (
              ports.cast ? (
                <SoundRoutes
                  cast={ports.cast}
                  sound={ports.sound}
                  audioFx={ports.audioFx}
                  diagnostic={alt}
                  settings={settings('Sound')}
                />
              ) : (
                <SoundPanel
                  state={sound}
                  diagnostic={alt}
                  onVolume={(volume) => shell.setVolume(volume)}
                  onOutput={({ id }) => ports.sound.select(id)}
                  onInput={({ id }) => {
                    ports.sound.selectInput?.(id);
                    ports.audioFx?.selectDevice(id);
                  }}
                  onSettings={settings('Sound')}
                />
              )
            ) : null,
        },
      input !== undefined &&
        visible('input', locked || sources.length > 1) && {
          id: 'input',
          label: t('Input Sources'),
          symbol: <InputBadge solid={isSolidInputBadge(input)}>{input.short}</InputBadge>,
          panel:
            open === 'input' ? (
              <InputPanel
                sources={sources.map((s) => ({
                  ...s,
                  name: layouts.includes(s.id as Layout) ? t(s.id as Layout) : s.name,
                }))}
                onSelect={({ id }) => {
                  ports.input.select(id);
                  show(null);
                }}
                onSettings={settings('Keyboard')}
              />
            ) : null,
        },
      battery.available &&
        visible('battery', !battery.plugged || battery.charging) && {
          id: 'battery',
          label: t('Battery'),
          symbol: (
            <Row gapPx={4}>
              {menu.percent && <Text size={12}>{Math.round(battery.level)}%</Text>}
              <BatteryIcon
                level={battery.level}
                charging={battery.charging || battery.plugged}
                lowPower={battery.lowPower}
              />
            </Row>
          ),
          panel:
            open === 'battery' ? (
              <BatteryPanel
                state={{ ...battery, ...batteryDetail(t, battery) }}
                diagnostic={alt}
                onLowPower={ports.battery.setLowPower}
                onSettings={settings('Battery')}
              />
            ) : null,
        },
      (wifi.available || wifi.cable !== undefined) &&
        visible('wifi', wifi.enabled || wifi.cable !== undefined) && {
          id: 'wifi',
          label: t(wifi.cable ? 'Ethernet' : 'Wi-Fi'),
          symbol: <NetworkGlyph wifi={wifi} size={18} />,
          panel:
            open === 'wifi' ? (
              <NetworkPanel diagnostic={alt} onSettings={settings('Wi-Fi')} />
            ) : null,
        },
      !locked &&
        visible('search', false) && {
          id: 'search',
          label: t('Search'),
          symbol: <KgxIcon name="search" size={16} />,
          onActivate: () => shell.command('search'),
        },
      !locked && {
        id: 'control',
        label: t('Control Center'),
        symbol: (
          <Row align="center" gapPx={5}>
            <ControlCenterIcon size={16} />
            {mediaPrivacy.dotTone && (
              <PrivacyDot
                tone={mediaPrivacy.dotTone}
                size={6}
                label={`Privacy active: ${mediaPrivacy.dotTone}`}
              />
            )}
          </Row>
        ),
        floating: true,
        panel:
          open === 'control' ? (
            <TahoeControlCenter onOpenStatus={show} privacyBanner={mediaPrivacy.banner} />
          ) : null,
      },
      !locked && {
        id: 'clock',
        label: '',
        symbol: <BarClock />,
        floating: true,
        onOptionActivate: () => quiet(!quietOn),
        panel: open === 'clock' ? <ConnectedNotificationCenter show={show} /> : null,
      },
    ];
    return all.filter((status): status is BarStatus => status !== false);
  }, [
    shell,
    ports,
    menu,
    access,
    bluetooth,
    locked,
    camera,
    alt,
    t,
    quietOn,
    focusActive,
    focusState.modeId,
    focusState.shareStatus,
    wifi,
    sound,
    cast,
    battery,
    sources,
    input,
    open,
    show,
    quiet,
    mediaPrivacy,
    captureState.phase,
    captureState.recordingElapsedMs,
    pinnedControls,
    shortcuts,
  ]);
}

import { useTranslation } from '../locale/i18n.js';
import { isSolidInputBadge, layouts, type Layout } from '../settings/preferences.js';

/** What the battery does, and for how long, in the words of the person. */
function batteryDetail(
  t: ReturnType<typeof useTranslation>,
  { minutes, charging, plugged, level, detail }: BatteryState,
): Pick<BatteryState, 'detail'> {
  if (minutes === undefined) {
    if (detail !== undefined || (!plugged && !charging)) return {};
    return { detail: t(charging ? 'charging' : level >= 100 ? 'charged' : 'notCharging') };
  }
  const time = t(minutes < 60 ? 'inMinutes' : 'inHours', {
    hours: Math.floor(minutes / 60),
    minutes: minutes % 60,
  });
  return { detail: t(charging ? 'untilFull' : 'untilEmpty', { time }) };
}

function AccessPanel() {
  const shell = useShell();
  const prefs = useShellSelector((s) => s.wishes.lock);
  const t = useTranslation();
  return (
    <Stack gapPx={8} paddingPx={12}>
      {(['reducedMotion', 'opaque', 'contrast', 'keyboard'] as const).map((k) => (
        <Toggle
          key={k}
          label={t(k)}
          isOn={prefs[k]}
          onIsOnChange={(v) => shell.wish({ lock: { ...prefs, [k]: v } })}
        />
      ))}
    </Stack>
  );
}
export function LockStatusBar({ camera }: { camera: boolean }) {
  const [bar, setBar] = React.useState<{ readonly id: string; readonly alt: boolean } | null>(null);
  const show = React.useCallback(
    (id: string | null, options?: MenuBarOpenOptions) =>
      setBar(id === null ? null : { id, alt: options?.alt === true }),
    [],
  );
  const status = useStatus(bar?.id ?? null, show, 'lockscreen', camera, bar?.alt === true);
  return (
    <Box
      dataKind="lock-status"
      style={{
        layout: {
          position: 'absolute',
          inset: { top: px(4), left: px(6), right: px(6) },
          zIndex: 2,
        },
      }}
    >
      <MenuBar
        surface="none"
        menus={[]}
        status={status}
        open={bar?.id ?? null}
        onOpenChange={show}
      />
    </Box>
  );
}
