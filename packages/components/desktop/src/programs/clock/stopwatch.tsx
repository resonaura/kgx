/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial, type UiTheme } from '@kgx/ir';
import {
  Box,
  Button,
  Canvas,
  Row,
  ScrollView,
  SegmentedControl,
  Stack,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { formatStopwatchMs, type ClockSession } from './session.js';
import type { StopwatchDisplayMode } from './types.js';
import { useTranslation } from '../../locale/i18n.js';

const CHRONO_SIZE = 228;

function drawChronographDial(
  ctx: CanvasRenderingContext2D,
  size: number,
  elapsedMs: number,
  currentLapMs: number,
  hasLaps: boolean,
  theme: UiTheme,
): void {
  const css = (value: Parameters<typeof resolveColorToCss>[0]): string =>
    resolveColorToCss(value, theme, false);

  const s = size;
  const cx = s / 2;
  const cy = s / 2;
  const r = s * 0.455;
  ctx.clearRect(0, 0, s, s);

  const ink = css(colorToken('textPrimary'));
  const secondaryInk = css(colorToken('textSecondary'));
  const tickMuted = css(colorToken('textMuted', 0.48));
  const accent = css(colorToken('accent'));
  const info = css(colorToken('info'));
  const faceFill = css(colorToken('card'));
  const ringBorder = css(colorToken('border'));
  const surface = css(colorToken('surface'));

  // Outer dial background
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r + 6, 0, Math.PI * 2);
  ctx.fillStyle = faceFill;
  ctx.fill();
  ctx.strokeStyle = ringBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 240 quarter-second / 1-second / 5-second ticks
  for (let i = 0; i < 240; i++) {
    const angle = (i / 240) * Math.PI * 2 - Math.PI / 2;
    const isMajor5 = i % 20 === 0;
    const isSecond = i % 4 === 0;
    const inner = r - (isMajor5 ? 12 : isSecond ? 8 : 4.5);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
    ctx.strokeStyle = isMajor5 ? ink : isSecond ? secondaryInk : tickMuted;
    ctx.lineWidth = isMajor5 ? 1.8 : isSecond ? 1.15 : 0.75;
    ctx.stroke();
  }

  // Main dial numerals (60, 5, 10, ..., 55)
  ctx.fillStyle = ink;
  ctx.font = '500 13px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const label = i === 0 ? '60' : String(i * 5);
    const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const nr = r - 24;
    ctx.fillText(label, cx + Math.cos(angle) * nr, cy + Math.sin(angle) * nr);
  }

  // 30-minute sub-dial at 12 o'clock
  const subCy = cy - r * 0.36;
  const subR = r * 0.275;
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 10 === 0;
    const minTick = i % 2 === 0;
    const inn = subR - (major ? 5.5 : minTick ? 3.5 : 2.2);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * inn, subCy + Math.sin(a) * inn);
    ctx.lineTo(cx + Math.cos(a) * subR, subCy + Math.sin(a) * subR);
    ctx.strokeStyle = major ? ink : tickMuted;
    ctx.lineWidth = major ? 1.25 : 0.75;
    ctx.stroke();
  }
  ctx.font = '500 8px Inter, system-ui, sans-serif';
  ctx.fillStyle = secondaryInk;
  for (const val of [30, 5, 10, 15, 20, 25]) {
    const a = ((val % 30) / 30) * Math.PI * 2 - Math.PI / 2;
    const nr = subR - 10.5;
    ctx.fillText(String(val), cx + Math.cos(a) * nr, subCy + Math.sin(a) * nr);
  }
  const minAngle = (((elapsedMs / 60_000) % 30) / 30) * Math.PI * 2 - Math.PI / 2;
  ctx.beginPath();
  ctx.moveTo(cx, subCy);
  ctx.lineTo(cx + Math.cos(minAngle) * (subR - 3), subCy + Math.sin(minAngle) * (subR - 3));
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, subCy, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();

  // Embedded digital readout in lower half
  ctx.font = '500 15px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = ink;
  ctx.fillText(formatStopwatchMs(elapsedMs), cx, cy + r * 0.36);

  // Split-lap ghost hand when laps have been recorded
  if (hasLaps) {
    const lapAngle = (((currentLapMs / 1_000) % 60) / 60) * Math.PI * 2 - Math.PI / 2;
    ctx.beginPath();
    ctx.moveTo(cx - Math.cos(lapAngle) * 16, cy - Math.sin(lapAngle) * 16);
    ctx.lineTo(cx + Math.cos(lapAngle) * (r - 2), cy + Math.sin(lapAngle) * (r - 2));
    ctx.strokeStyle = info;
    ctx.lineWidth = 1.75;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Primary 60-second sweep hand
  const secAngle = (((elapsedMs / 1_000) % 60) / 60) * Math.PI * 2 - Math.PI / 2;
  ctx.beginPath();
  ctx.moveTo(cx - Math.cos(secAngle) * 18, cy - Math.sin(secAngle) * 18);
  ctx.lineTo(cx + Math.cos(secAngle) * (r - 1), cy + Math.sin(secAngle) * (r - 1));
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Center pinion cap
  ctx.beginPath();
  ctx.arc(cx, cy, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = accent;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy, 1.9, 0, Math.PI * 2);
  ctx.fillStyle = surface;
  ctx.fill();
  ctx.restore();
}

/** Stopwatch tab: zero-drift monotonic Digital & Analog Chronograph with live lap ranking. */
export function StopwatchTab({ session }: { readonly session: ClockSession }): React.ReactElement {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );
  const sw = state.stopwatch;
  const [, setFrame] = React.useState(0);

  React.useEffect(() => {
    if (!sw.running) return undefined;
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
  }, [sw.running]);

  const elapsedMs = session.stopwatchElapsedMs();
  const currentLapMs = session.stopwatchCurrentLapMs();

  const { fastestLap, slowestLap } = React.useMemo(() => {
    if (sw.laps.length < 2) return { fastestLap: -1, slowestLap: -1 };
    let fast = sw.laps[0]!;
    let slow = sw.laps[0]!;
    for (const lap of sw.laps) {
      if (lap.splitMs < fast.splitMs) fast = lap;
      if (lap.splitMs > slow.splitMs) slow = lap;
    }
    return { fastestLap: fast.number, slowestLap: slow.number };
  }, [sw.laps]);

  const drawChrono = React.useCallback(
    (ctx: CanvasRenderingContext2D, dim: { readonly width: number; readonly height: number }) => {
      drawChronographDial(
        ctx,
        Math.min(dim.width, dim.height) || CHRONO_SIZE,
        elapsedMs,
        currentLapMs,
        sw.laps.length > 0,
        theme,
      );
    },
    [elapsedMs, currentLapMs, sw.laps.length, theme],
  );

  const canLapOrReset = sw.running || elapsedMs > 0;
  const showLiveLapRow = sw.running || elapsedMs > 0;

  return (
    <Stack
      gapPx={16}
      align="center"
      style={{
        layout: {
          flexGrow: 1,
          width: pct(100),
          minHeight: px(0),
          padding: insets(12, 24, 18, 24),
        },
      }}
    >
      <Row justify="center" style={{ layout: { width: pct(100), flexShrink: 0 } }}>
        <SegmentedControl<StopwatchDisplayMode>
          aria-label={t('Stopwatch display mode')}
          size="sm"
          value={sw.displayMode}
          items={[
            { value: 'digital', label: t('Digital') },
            { value: 'analog', label: t('Analog') },
          ]}
          onChange={(mode) => session.setStopwatchMode(mode)}
        />
      </Row>

      {sw.displayMode === 'analog' ? (
        <Box
          dataKind="clock-stopwatch-analog"
          style={{
            layout: {
              width: px(CHRONO_SIZE),
              height: px(CHRONO_SIZE),
              flexShrink: 0,
            },
          }}
        >
          <Canvas
            width={CHRONO_SIZE}
            height={CHRONO_SIZE}
            onDraw={drawChrono}
            aria-label={t('Stopwatch chronograph {time}', { time: formatStopwatchMs(elapsedMs) })}
          />
        </Box>
      ) : (
        <Stack
          dataKind="clock-stopwatch-digital"
          gapPx={4}
          align="center"
          justify="center"
          style={{ layout: { padding: insets(28, 0, 20, 0), flexShrink: 0 } }}
        >
          <Text
            size={68}
            weight={400}
            style={{ typography: { tabularNums: true, lineHeight: 1.05 } }}
          >
            {formatStopwatchMs(elapsedMs)}
          </Text>
          {sw.laps.length > 0 && (
            <Text size={14} tone="secondary" style={{ typography: { tabularNums: true } }}>
              {t('Lap {number} · {time}', {
                number: sw.laps.length + 1,
                time: formatStopwatchMs(currentLapMs),
              })}
            </Text>
          )}
        </Stack>
      )}

      {/* Primary circular Lap/Reset and Start/Stop action buttons using theme semantic hues */}
      <Row
        align="center"
        justify="center"
        gapPx={48}
        style={{ layout: { width: pct(100), flexShrink: 0 } }}
      >
        <Button
          aria-label={sw.running ? t('Lap') : t('Reset')}
          variant="secondary"
          disabled={!canLapOrReset}
          onClick={() => (sw.running ? session.recordLap() : session.resetStopwatch())}
          style={{
            layout: { width: px(76), height: px(76), padding: insets(0) },
            corners: corners(38, 'round'),
          }}
        >
          {sw.running ? t('Lap') : t('Reset')}
        </Button>

        <Button
          aria-label={sw.running ? t('Stop') : t('Start')}
          variant="secondary"
          onClick={() => session.toggleStopwatch()}
          style={{
            layout: { width: px(76), height: px(76), padding: insets(0) },
            corners: corners(38, 'round'),
            material: new SolidMaterial(
              sw.running ? colorToken('critical', 0.2) : colorToken('success', 0.2),
            ),
            border: {
              width: 1.5,
              style: 'solid',
              color: sw.running ? colorToken('critical') : colorToken('success'),
            },
            typography: {
              weight: 600,
              color: sw.running ? colorToken('critical') : colorToken('success'),
            },
          }}
        >
          {sw.running ? t('Stop') : t('Start')}
        </Button>
      </Row>

      {/* Laps table */}
      <Stack
        gapPx={0}
        style={{
          layout: {
            width: pct(100),
            maxWidth: px(540),
            flexGrow: 1,
            minHeight: px(0),
            overflow: 'hidden',
          },
          corners: corners(14, 'superellipse', 1.4),
          border: { width: 1, style: 'solid', color: colorToken('border') },
          material: new SolidMaterial(colorToken('card')),
        }}
      >
        <Row
          align="center"
          justify="between"
          style={{ layout: { padding: insets(8, 16), flexShrink: 0, width: pct(100) } }}
        >
          <Text size={11.5} weight={600} tone="secondary" style={{ layout: { width: px(90) } }}>
            {t('Lap')}
          </Text>
          <Text
            size={11.5}
            weight={600}
            tone="secondary"
            style={{ layout: { flexGrow: 1 }, typography: { align: 'right' } }}
          >
            {t('Lap Time')}
          </Text>
          <Text
            size={11.5}
            weight={600}
            tone="secondary"
            style={{ layout: { width: px(120) }, typography: { align: 'right' } }}
          >
            {t('Total Time')}
          </Text>
        </Row>
        <Box
          style={{
            layout: { width: pct(100), height: px(1), flexShrink: 0 },
            material: new SolidMaterial(colorToken('separator')),
          }}
        />

        <ScrollView orientation="vertical" style={{ layout: { flexGrow: 1, width: pct(100) } }}>
          <Stack gapPx={0} style={{ layout: { width: pct(100) } }}>
            {!showLiveLapRow && sw.laps.length === 0 ? (
              <Box style={{ layout: { padding: insets(24, 16) } }}>
                <Text size={13} tone="secondary" style={{ typography: { align: 'center' } }}>
                  {t('Press Start or Space to begin timing.')}
                </Text>
              </Box>
            ) : (
              <>
                {showLiveLapRow && (
                  <>
                    <Row
                      align="center"
                      justify="between"
                      style={{ layout: { padding: insets(9, 16), width: pct(100) } }}
                    >
                      <Text size={13.5} weight={500} style={{ layout: { width: px(90) } }}>
                        {t('Lap {number}', { number: sw.laps.length + 1 })}
                      </Text>
                      <Text
                        size={13.5}
                        style={{
                          layout: { flexGrow: 1 },
                          typography: { tabularNums: true, align: 'right' },
                        }}
                      >
                        {formatStopwatchMs(currentLapMs)}
                      </Text>
                      <Text
                        size={13.5}
                        tone="secondary"
                        style={{
                          layout: { width: px(120) },
                          typography: { tabularNums: true, align: 'right' },
                        }}
                      >
                        {formatStopwatchMs(elapsedMs)}
                      </Text>
                    </Row>
                    <Box
                      style={{
                        layout: { width: pct(100), height: px(1), flexShrink: 0 },
                        material: new SolidMaterial(colorToken('separator')),
                      }}
                    />
                  </>
                )}

                {sw.laps.map((lap) => {
                  const isFastest = lap.number === fastestLap;
                  const isSlowest = lap.number === slowestLap;
                  const rowColor = isFastest
                    ? colorToken('success')
                    : isSlowest
                      ? colorToken('critical')
                      : colorToken('textPrimary');
                  return (
                    <Stack key={lap.number} gapPx={0} style={{ layout: { width: pct(100) } }}>
                      <Row
                        dataKind={
                          isFastest
                            ? 'clock-lap-fastest'
                            : isSlowest
                              ? 'clock-lap-slowest'
                              : 'clock-lap-row'
                        }
                        align="center"
                        justify="between"
                        style={{ layout: { padding: insets(9, 16), width: pct(100) } }}
                      >
                        <Text
                          size={13.5}
                          weight={isFastest || isSlowest ? 600 : 400}
                          style={{ layout: { width: px(90) }, typography: { color: rowColor } }}
                        >
                          {t('Lap {number}', { number: lap.number })}
                        </Text>
                        <Text
                          size={13.5}
                          weight={isFastest || isSlowest ? 600 : 400}
                          style={{
                            layout: { flexGrow: 1 },
                            typography: { tabularNums: true, align: 'right', color: rowColor },
                          }}
                        >
                          {formatStopwatchMs(lap.splitMs)}
                        </Text>
                        <Text
                          size={13.5}
                          tone="secondary"
                          style={{
                            layout: { width: px(120) },
                            typography: { tabularNums: true, align: 'right' },
                          }}
                        >
                          {formatStopwatchMs(lap.totalMs)}
                        </Text>
                      </Row>
                      <Box
                        style={{
                          layout: { width: pct(100), height: px(1), flexShrink: 0 },
                          material: new SolidMaterial(colorToken('separator')),
                        }}
                      />
                    </Stack>
                  );
                })}
              </>
            )}
          </Stack>
        </ScrollView>
      </Stack>
    </Stack>
  );
}
