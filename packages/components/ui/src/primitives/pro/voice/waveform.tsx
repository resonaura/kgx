/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, px, SolidMaterial, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../../../styles/sheet.js';
import { Box, Row, Text } from '../../elements.js';
import { useSay } from '../../provider/language.js';

export function getAudioPeaks(samples: readonly number[], bars = 40): number[] {
  if (bars <= 0) return [];
  if (samples.length === 0) {
    return Array.from({ length: bars }, (_, i) => {
      const wave = 0.35 + 0.5 * Math.abs(Math.sin(i * 0.42 + 0.6));
      return Math.round(wave * 100) / 100;
    });
  }
  const chunk = Math.max(1, samples.length / bars);
  const out: number[] = [];
  let maxVal = 0.0001;
  for (let i = 0; i < bars; i++) {
    const start = Math.floor(i * chunk);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * chunk)));
    let peak = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j] ?? 0);
      if (v > peak) peak = v;
    }
    if (peak > maxVal) maxVal = peak;
    out.push(peak);
  }
  return out.map((v) => Math.max(0.08, Math.round((v / maxVal) * 100) / 100));
}

export interface WaveformProps {
  readonly peaks?: readonly number[];
  readonly progress?: number;
  readonly barWidth?: number;
  readonly barGap?: number;
  readonly height?: number;
  readonly isInteractive?: boolean;
  readonly onSeek?: (progress: number) => void;
  readonly ariaLabel?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function Waveform({
  peaks,
  progress = 0,
  barWidth = 3,
  barGap = 2,
  height = 36,
  isInteractive = true,
  onSeek,
  ariaLabel: ownAriaLabel,
  className,
  style,
}: WaveformProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Audio waveform');
  const normalized = React.useMemo(() => peaks ?? getAudioPeaks([], 36), [peaks]);
  const clamped = Math.max(0, Math.min(1, progress));

  const handlePointer = React.useCallback(
    (ev: HostSurfacePointerEvent) => {
      if (!isInteractive || !onSeek || ev.rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (ev.clientX - ev.rect.left) / ev.rect.width));
      onSeek(ratio);
    },
    [isInteractive, onSeek],
  );

  const barsRow = (
    <Row gapPx={barGap} align="center" style={{ layout: { height: px(height) } }}>
      {normalized.map((amp, i) => {
        const barRatio = normalized.length > 1 ? i / (normalized.length - 1) : 0;
        const active = barRatio <= clamped && clamped > 0;
        const barHeight = Math.max(4, Math.round(Math.max(0.1, Math.min(1, amp)) * height));
        return (
          <Box
            key={i}
            style={{
              layout: { width: px(barWidth), height: px(barHeight) },
              material: new SolidMaterial(colorToken(active ? 'accent' : 'textMuted')),
              opacity: active ? 1 : 0.45,
              corners: corners(999, 'round'),
            }}
          />
        );
      })}
    </Row>
  );

  if (!isInteractive) {
    return (
      <Box className={className} dataKind="waveform" ariaLabel={ariaLabel} style={style}>
        {barsRow}
      </Box>
    );
  }

  return (
    <Box
      role="slider"
      ariaLabel={ariaLabel}
      ariaValueMin={0}
      ariaValueMax={100}
      ariaValueNow={Math.round(clamped * 100)}
      className={className}
      dataKind="waveform"
      onPointerDownEvent={handlePointer}
      style={composeStyles({ cursor: 'pointer' }, style)}
    >
      {barsRow}
    </Box>
  );
}

export interface VoiceVisualizerProps {
  readonly levels?: readonly number[];
  readonly isActive?: boolean;
  readonly isPaused?: boolean;
  readonly barCount?: number;
  readonly height?: number;
  readonly label?: string;
  readonly className?: string;
  readonly style?: UiStyleSpec;
}

export function VoiceVisualizer({
  levels,
  isActive = false,
  isPaused = false,
  barCount = 24,
  height = 32,
  label,
  className,
  style,
}: VoiceVisualizerProps): React.ReactElement {
  const t = useSay();
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    if (!isActive || isPaused || levels) return;
    const timer = setInterval(() => setTick((t) => (t + 1) % 32), 140);
    return () => clearInterval(timer);
  }, [isActive, isPaused, levels]);

  const bars = React.useMemo(() => {
    if (levels && levels.length > 0) return levels.slice(0, barCount);
    return Array.from({ length: barCount }, (_, i) => {
      if (!isActive) return 0.16;
      const base = Math.abs(Math.sin((i + tick) * 0.55)) * 0.72 + 0.22;
      return isPaused ? 0.2 : Math.min(1, base);
    });
  }, [levels, barCount, isActive, isPaused, tick]);

  return (
    <Row
      gapPx={6}
      align="center"
      className={className}
      dataKind="voice-visualizer"
      role="status"
      ariaLabel={label ?? (isActive ? t('Voice active') : t('Voice idle'))}
      style={style}
    >
      <Row gapPx={2} align="center" style={{ layout: { height: px(height) } }}>
        {bars.map((v, i) => (
          <Box
            key={i}
            style={{
              layout: { width: px(3), height: px(Math.max(4, Math.round(v * height))) },
              material: new SolidMaterial(
                colorToken(isActive && !isPaused ? 'accent' : 'textMuted'),
              ),
              opacity: isActive && !isPaused ? 0.92 : 0.4,
              corners: corners(999, 'round'),
            }}
          />
        ))}
      </Row>
      {label && (
        <Text size={12} tone="muted">
          {label}
        </Text>
      )}
    </Row>
  );
}
