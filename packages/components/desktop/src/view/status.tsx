/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, px, SolidMaterial } from '@kgx/ir';
import {
  BAR,
  BatteryIcon,
  BatteryPanel,
  BluetoothPanel,
  FocusPanel,
  InputBadge,
  InputPanel,
  MenuBar,
  NotificationCenter,
  PrivacyDot,
  SoundPanel,
  VolumeIcon,
  WifiIcon,
  WifiPanel,
  type BarStatus,
  type BatteryState,
} from '@kgx/shell';
import { Box, KgxIcon, Text, Row, Canvas, Stack, Toggle, useKgxUi } from '@kgx/ui';
import { useMediaPrivacyStatus } from '../privacy/indicators.js';
import { NotificationCenterWidgets } from '../widgets/view/nc-stack.js';
import { TahoeControlCenter } from '../controls/panel.js';
import { CONTROL_BY_ID } from '../controls/catalog.js';
import { openSettings, runControlAction } from '../controls/actions.js';
import { useApps, usePort, useShell, useShellSelector } from './context.js';

function ConnectedBluetoothPanel({ onSettings }: { readonly onSettings?: () => void }) {
  const { bluetooth } = useShell().ports;
  const state = usePort(bluetooth);
  return (
    <BluetoothPanel
      state={state}
      onToggle={bluetooth.enable}
      onSelect={({ id, connected }) => bluetooth.connect(id, !connected)}
      onSettings={onSettings}
    />
  );
}

function ConnectedControlPanel({
  show,
  privacyBanner,
}: {
  readonly show: (id: string | null) => void;
  readonly privacyBanner?: React.ReactNode;
}) {
  return <TahoeControlCenter onOpenStatus={show} privacyBanner={privacyBanner} />;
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
      onOpen={port.open}
      onDismiss={port.dismiss}
      onAction={port.act}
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

function formatRecTime(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

export function useStatus(
  open: string | null,
  show: (id: string | null) => void,
  surface: 'menubar' | 'lockscreen' = 'menubar',
  camera = false,
): readonly BarStatus[] {
  const shell = useShell();
  const { ports } = shell;
  const quietOn = useShellSelector((state) => state.wishes.quiet);
  const menu = useShellSelector((s) => s.wishes.menu);
  const access = useShellSelector((s) => s.wishes.lock.accessibility);
  const bluetooth = usePort(ports.bluetooth);
  const t = useTranslation();
  const locked = surface === 'lockscreen';
  const wifi = usePort(ports.wifi);
  const sound = usePort(ports.sound);
  const battery = usePort(ports.battery);
  const sources = usePort(ports.input);
  const input = sources.find(({ selected }) => selected) ?? sources[0];
  const quiet = React.useCallback((on: boolean): void => shell.wish({ quiet: on }), [shell]);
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
        visible('focus', quietOn) && {
          id: 'focus',
          label: t('Focus'),
          symbol: <KgxIcon name="moon" size={16} />,
          panel:
            open === 'focus' ? (
              <FocusPanel
                enabled={quietOn}
                onToggle={quiet}
                onSettings={settings('Notifications')}
              />
            ) : null,
        },
      !locked &&
        bluetooth.available &&
        visible('bluetooth', bluetooth.enabled) && {
          id: 'bluetooth',
          label: t('Bluetooth'),
          symbol: <KgxIcon name="link" size={16} />,
          panel:
            open === 'bluetooth' ? (
              <ConnectedBluetoothPanel onSettings={settings('Bluetooth')} />
            ) : null,
        },
      !locked &&
        sound.available &&
        visible('sound', !sound.muted && sound.volume > 0) && {
          id: 'sound',
          label: t('Sound'),
          symbol: <VolumeIcon level={sound.muted ? 0 : sound.volume} size={18} />,
          panel:
            open === 'sound' ? (
              <SoundPanel
                state={sound}
                onVolume={(volume) => shell.setVolume(volume)}
                onOutput={({ id }) => ports.sound.select(id)}
                onSettings={settings('Sound')}
              />
            ) : null,
        },
      input !== undefined &&
        visible('input', locked || sources.length > 1) && {
          id: 'input',
          label: t('Input'),
          symbol: <InputBadge>{input.short}</InputBadge>,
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
                onLowPower={ports.battery.setLowPower}
                onSettings={settings('Battery')}
              />
            ) : null,
        },
      wifi.available &&
        visible('wifi', wifi.enabled) && {
          id: 'wifi',
          label: t('Wi-Fi'),
          symbol: (
            <WifiIcon
              off={!wifi.enabled}
              strength={
                wifi.enabled ? (wifi.networks.find(({ connected }) => connected)?.strength ?? 0) : 0
              }
              size={18}
            />
          ),
          panel:
            open === 'wifi' ? (
              <WifiPanel
                state={wifi}
                onToggle={ports.wifi.enable}
                onSelect={({ id }) => ports.wifi.connect(id)}
                onSettings={settings('Wi-Fi')}
              />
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
            <KgxIcon name="sliders" size={17} />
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
            <ConnectedControlPanel show={show} privacyBanner={mediaPrivacy.banner} />
          ) : null,
      },
      !locked && {
        id: 'clock',
        label: '',
        symbol: <BarClock />,
        floating: true,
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
    t,
    quietOn,
    wifi,
    sound,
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
  ]);
}

import { useTranslation } from '../locale/i18n.js';
import { layouts, type Layout } from '../settings/preferences.js';
import {
  formatSystemDate,
  formatSystemTime,
  useSystemNow,
  useSystemTimeLocale,
} from '../locale/system.js';
import { wallDate } from '../locale/zones.js';
import { resolveColorToCss } from '@kgx/host';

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
  const [open, show] = React.useState<string | null>(null);
  const status = useStatus(open, show, 'lockscreen', camera);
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
      <MenuBar surface="none" menus={[]} status={status} open={open} onOpenChange={show} />
    </Box>
  );
}

const BarClock = React.memo(function BarClock() {
  const s = useSystemTimeLocale();
  const menu = useShellSelector((state) => state.wishes.menu);
  const { viewport, theme } = useKgxUi();
  const now = useSystemNow(menu.seconds || menu.flash);
  const date = menu.date === 'always' || (menu.date === 'space' && viewport.width >= 820);
  const prefix =
    date || menu.weekday
      ? formatSystemDate(s, now, {
          weekday: menu.weekday ? 'short' : undefined,
          day: date ? 'numeric' : undefined,
          month: date ? 'short' : undefined,
        })
      : '';
  const time = formatSystemTime(s, now, {
    seconds: menu.seconds,
    period: menu.period,
    flash: menu.flash && !viewport.reducedMotion,
  });
  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D) => {
      const wall = wallDate(now, s.timeZone);
      ctx.clearRect(0, 0, 18, 18);
      ctx.strokeStyle = resolveColorToCss(colorToken('textPrimary'), theme, false);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(9, 9, 8, 0, 2 * Math.PI);
      ctx.stroke();
      for (const [turn, r] of [
        [(wall.getUTCHours() + wall.getUTCMinutes() / 60) / 12, 4],
        [wall.getUTCMinutes() / 60, 6],
      ]) {
        ctx.beginPath();
        ctx.moveTo(9, 9);
        ctx.lineTo(9 + r * Math.sin(turn * 2 * Math.PI), 9 - r * Math.cos(turn * 2 * Math.PI));
        ctx.stroke();
      }
    },
    [theme, now, s.timeZone],
  );
  return (
    <Row gapPx={4}>
      <Text
        size={BAR.font}
        weight={500}
        style={{ typography: { whiteSpace: 'nowrap', color: colorToken('textPrimary') } }}
      >
        {[prefix, menu.analog ? '' : time].filter(Boolean).join('  ')}
      </Text>
      {menu.analog && <Canvas width={18} height={18} aria-label={time} onDraw={draw} />}
    </Row>
  );
});
