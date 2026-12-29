/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiTheme } from '@kgx/ir';
import {
  Box,
  Button,
  Canvas,
  Card,
  CloseButton,
  Input,
  KgxIcon,
  Row,
  ScrollView,
  Stack,
  Text,
  useKgxUi,
  WheelPicker,
} from '@kgx/ui';
import { useSystemTimeLocale, formatSystemTime, offsetMs } from '../../locale/system.js';
import { formatTimerDurationCompact, formatTimerRemaining, type ClockSession } from './session.js';
import { SoundPickerSheet, SoundTriggerButton } from './sound-picker.js';
import { soundLabelOf } from './sounds.js';
import type { ActiveTimer, ClockSoundId } from './types.js';
import { useLocalize, useTranslation } from '../../locale/i18n.js';

const numOpts = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ value: String(i), label: String(i) }));
const HOURS_OPTIONS = numOpts(24);
const MINUTES_OPTIONS = numOpts(60);
const SECONDS_OPTIONS = numOpts(60);

const PRESETS = [
  { label: '1m', ms: 60_000 },
  { label: '5m', ms: 5 * 60_000 },
  { label: '10m', ms: 10 * 60_000 },
  { label: '15m', ms: 15 * 60_000 },
  { label: '30m', ms: 30 * 60_000 },
] as const;

function drawTimerRing(
  ctx: CanvasRenderingContext2D,
  size: number,
  progress: number,
  running: boolean,
  theme: UiTheme,
): void {
  const css = (value: Parameters<typeof resolveColorToCss>[0]): string =>
    resolveColorToCss(value, theme, false);

  const cx = size / 2;
  const cy = size / 2;
  const line = 5.5;
  const r = size / 2 - line;
  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = css(colorToken('border'));
  ctx.lineWidth = line;
  ctx.stroke();

  const clamped = Math.max(0, Math.min(1, progress));
  if (clamped > 0.001) {
    const start = -Math.PI / 2;
    const end = start + clamped * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, start, end);
    ctx.strokeStyle = css(running ? colorToken('accent') : colorToken('accent', 0.42));
    ctx.lineWidth = line;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

function ActiveTimerCard({
  timer,
  remainingMs,
  theme,
  onTogglePause,
  onCancel,
}: {
  readonly timer: ActiveTimer;
  readonly remainingMs: number;

  readonly theme: UiTheme;
  readonly onTogglePause: () => void;
  readonly onCancel: () => void;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const progress = timer.durationMs > 0 ? remainingMs / timer.durationMs : 0;
  const system = useSystemTimeLocale();
  const endLabel = formatSystemTime(
    system,
    new Date((timer.endsAt ?? Date.now() + remainingMs) + offsetMs(system)),
  );

  const draw = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      drawTimerRing(ctx, Math.min(dim.width, dim.height) || 108, progress, timer.running, theme);
    },
    [progress, timer.running, theme],
  );

  return (
    <Card
      variant="plain"
      radiusPx={18}
      paddingPx={16}
      dataKind="clock-timer-card"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          gap: px(16),
          minWidth: px(0),
        },
      }}
    >
      <Box
        style={{
          layout: {
            position: 'relative',
            width: px(108),
            height: px(108),
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          },
        }}
      >
        <Box style={{ layout: { position: 'absolute', inset: insets(0) }, pointerEvents: 'none' }}>
          <Canvas width={108} height={108} onDraw={draw} aria-label={t('Timer progress ring')} />
        </Box>
        <Stack gapPx={2} align="center">
          <Text size={18} weight={500} style={{ typography: { tabularNums: true } }}>
            {formatTimerRemaining(remainingMs)}
          </Text>
          <Row align="center" gapPx={3} style={{ opacity: timer.running ? 0.85 : 0.45 }}>
            <KgxIcon name="bell" size={10} />
            <Text size={10.5} tone="secondary" style={{ typography: { tabularNums: true } }}>
              {endLabel}
            </Text>
          </Row>
        </Stack>
      </Box>

      <Stack gapPx={8} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
        <Stack gapPx={2}>
          <Text size={15} weight={600} style={{ typography: { truncate: true } }}>
            {localize(timer.label) || formatTimerDurationCompact(timer.durationMs)}
          </Text>
          <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
            {`${formatTimerDurationCompact(timer.durationMs)} · ${localize(soundLabelOf(timer.sound))}`}
          </Text>
        </Stack>

        <Row gapPx={8} align="center">
          <Button
            size="sm"
            variant={timer.running ? 'secondary' : 'primary'}
            icon={<KgxIcon name={timer.running ? 'pause' : 'play'} size={13} />}
            onClick={onTogglePause}
          >
            {timer.running ? t('Pause') : t('Resume')}
          </Button>
          <CloseButton
            size="sm"
            variant="secondary"
            aria-label={t('Cancel {name}', { name: localize(timer.label) || t('Timer') })}
            onPress={onCancel}
          />
        </Row>
      </Stack>
    </Card>
  );
}

/** Timers tab: unified 3D wheel duration picker, concurrent active timers grid, and 1-click Recents. */
export function TimersTab({
  session,
  windowWidth,
  windowHeight = 620,
}: {
  readonly session: ClockSession;
  readonly windowWidth: number;
  readonly windowHeight?: number;
}): React.ReactElement {
  const t = useTranslation();
  const localize = useLocalize();
  const named = (label: string): string => localize(label) || t('Timer');
  const { theme } = useKgxUi();
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const view = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );

  const [hours, setHours] = React.useState(0);
  const [minutes, setMinutes] = React.useState(5);
  const [seconds, setSeconds] = React.useState(0);
  const [label, setLabel] = React.useState('');
  const [sound, setSound] = React.useState<ClockSoundId>('sunrise');
  const [pickingSound, setPickingSound] = React.useState(false);
  const [, setFrame] = React.useState(0);

  React.useEffect(() => () => session.sounds.stop(), [session]);

  const hasRunning = state.timers.some((t) => t.running);
  React.useEffect(() => {
    if (!hasRunning) return undefined;
    let alive = true;
    let raf = 0;
    const loop = (): void => {
      if (!alive) return;
      setFrame((n) => (n + 1) & 0x3fffffff);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [hasRunning]);

  const draftMs = (hours * 3600 + minutes * 60 + seconds) * 1_000;
  const startDraft = (): void => {
    if (draftMs <= 0) return;
    session.startTimer(draftMs, label, sound);
    setLabel('');
  };

  const applyPreset = (ms: number): void => {
    const total = Math.round(ms / 1_000);
    setHours(Math.floor(total / 3600));
    setMinutes(Math.floor((total % 3600) / 60));
    setSeconds(total % 60);
  };

  const columns = windowWidth < 680 ? 1 : 2;

  return (
    <Box
      style={{
        layout: {
          position: 'relative',
          display: 'flex',
          direction: 'column',
          flexGrow: 1,
          width: pct(100),
          height: pct(100),
          minWidth: px(0),
          minHeight: px(0),
          overflow: 'hidden',
        },
      }}
    >
      <ScrollView
        orientation="vertical"
        style={{ layout: { flexGrow: 1, width: pct(100), minWidth: px(0) } }}
      >
        <Stack
          gapPx={18}
          style={{ layout: { padding: insets(12, 20, 24, 20), width: pct(100), minWidth: px(0) } }}
        >
          {/* New Timer Creator Card with unified multi-column 3D WheelPicker */}
          <Card
            variant="plain"
            radiusPx={18}
            paddingPx={18}
            dataKind="clock-timer-creator"
            style={{ layout: { width: pct(100), minWidth: px(0) } }}
          >
            <Stack gapPx={14}>
              <Box style={{ layout: { width: pct(100), maxWidth: px(420), alignSelf: 'center' } }}>
                <WheelPicker
                  ariaLabel={t('Timer duration')}
                  columns={[
                    {
                      id: 'timer-hours',
                      label: t('Hours'),
                      options: HOURS_OPTIONS,
                      value: String(hours),
                      unit: t(hours === 1 ? 'hour' : 'hours'),
                      unitWidthPx: 44,
                      onChange: (val) => {
                        const n = Number.parseInt(val, 10);
                        if (Number.isFinite(n)) setHours(n);
                      },
                    },
                    {
                      id: 'timer-minutes',
                      label: t('Minutes'),
                      options: MINUTES_OPTIONS,
                      value: String(minutes),
                      unit: t('min'),
                      unitWidthPx: 32,
                      onChange: (val) => {
                        const n = Number.parseInt(val, 10);
                        if (Number.isFinite(n)) setMinutes(n);
                      },
                    },
                    {
                      id: 'timer-seconds',
                      label: t('Seconds'),
                      options: SECONDS_OPTIONS,
                      value: String(seconds),
                      unit: t('sec'),
                      unitWidthPx: 32,
                      onChange: (val) => {
                        const n = Number.parseInt(val, 10);
                        if (Number.isFinite(n)) setSeconds(n);
                      },
                    },
                  ]}
                />
              </Box>

              <Row justify="center" gapPx={6} style={{ layout: { width: pct(100), wrap: 'wrap' } }}>
                {PRESETS.map((preset) => (
                  <Button
                    key={preset.label}
                    size="sm"
                    variant="secondary"
                    onClick={() => applyPreset(preset.ms)}
                  >
                    {localize(preset.label)}
                  </Button>
                ))}
              </Row>

              <Row align="end" gapPx={10} style={{ layout: { width: pct(100), wrap: 'wrap' } }}>
                <Stack gapPx={6} style={{ layout: { flexGrow: 1, minWidth: px(160) } }}>
                  <Text size={12.5} weight={600} tone="muted">
                    {t('Label')}
                  </Text>
                  <Input
                    key={view.timerDraftFocusToken}
                    autoFocus={view.timerDraftFocusToken > 0}
                    fullWidth
                    size="sm"
                    aria-label={t('Timer label')}
                    placeholder={t('Optional (e.g. Tea, Focus)')}
                    value={label}
                    onChange={setLabel}
                    onSubmit={startDraft}
                  />
                </Stack>

                <Stack gapPx={6} style={{ layout: { width: px(232), flexShrink: 0 } }}>
                  <Text size={12.5} weight={600} tone="muted">
                    {t('When Timer Ends')}
                  </Text>
                  <SoundTriggerButton
                    value={sound}
                    sounds={session.sounds}
                    onOpen={() => setPickingSound(true)}
                  />
                </Stack>

                <Button
                  size="sm"
                  variant="primary"
                  disabled={draftMs <= 0}
                  icon={<KgxIcon name="play" size={14} />}
                  onClick={startDraft}
                >
                  {t('Start')}
                </Button>
              </Row>
            </Stack>
          </Card>

          {/* Active Concurrent Timers */}
          {state.timers.length > 0 && (
            <Stack gapPx={10}>
              <Text size={12.5} weight={600} tone="secondary">
                {t('Active Timers ({count})', { count: state.timers.length })}
              </Text>
              <Box
                dataKind="clock-active-timers"
                style={{
                  layout: {
                    display: 'grid',
                    gridColumns: columns,
                    gap: px(14),
                    width: pct(100),
                  },
                }}
              >
                {state.timers.map((timer) => (
                  <ActiveTimerCard
                    key={timer.id}
                    timer={timer}
                    remainingMs={session.timerRemainingMs(timer)}

                    theme={theme}
                    onTogglePause={() => session.toggleTimerPause(timer.id)}
                    onCancel={() => session.cancelTimer(timer.id)}
                  />
                ))}
              </Box>
            </Stack>
          )}

          {/* Recents */}
          {state.recentTimers.length > 0 && (
            <Stack gapPx={10}>
              <Text size={12.5} weight={600} tone="secondary">
                {t('Recents')}
              </Text>
              <Box
                dataKind="clock-recent-timers"
                style={{
                  layout: {
                    display: 'grid',
                    gridColumns: columns,
                    gap: px(10),
                    width: pct(100),
                  },
                }}
              >
                {state.recentTimers.map((recent) => (
                  <Card
                    key={recent.id}
                    variant="plain"
                    radiusPx={14}
                    paddingPx={12}
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        justifyContent: 'between',
                        gap: px(10),
                      },
                    }}
                  >
                    <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
                      <Text size={16} weight={500} style={{ typography: { tabularNums: true } }}>
                        {formatTimerDurationCompact(recent.durationMs)}
                      </Text>
                      <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
                        {`${named(recent.label)} · ${localize(soundLabelOf(recent.sound))}`}
                      </Text>
                    </Stack>
                    <Row gapPx={6} align="center">
                      <Button
                        size="sm"
                        variant="secondary"
                        aria-label={t('Start {name} timer', {
                          name:
                            localize(recent.label) || formatTimerDurationCompact(recent.durationMs),
                        })}
                        icon={<KgxIcon name="play" size={13} />}
                        onClick={() =>
                          session.startTimer(recent.durationMs, recent.label, recent.sound)
                        }
                        style={{
                          corners: corners(16, 'round'),
                          material: new SolidMaterial(colorToken('success', 0.18)),
                          typography: { color: colorToken('success') },
                        }}
                      />
                      <CloseButton
                        size="sm"
                        aria-label={t('Remove {name}', { name: named(recent.label) })}
                        onPress={() => session.deleteRecentTimer(recent.id)}
                      />
                    </Row>
                  </Card>
                ))}
              </Box>
            </Stack>
          )}
        </Stack>
      </ScrollView>

      {pickingSound && (
        <SoundPickerSheet
          value={sound}
          sounds={session.sounds}
          windowHeight={windowHeight}
          allowStopPlaying
          onSelect={setSound}
          onClose={() => setPickingSound(false)}
        />
      )}
    </Box>
  );
}
