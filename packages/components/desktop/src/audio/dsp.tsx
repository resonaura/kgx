/* SPDX-License-Identifier: Apache-2.0 */

import * as React from 'react';
import { Box, Button, Row, Section, Slider, Text, Toggle } from '@kgx/ui';
import { colorToken, corners, insets, px, SolidMaterial } from '@kgx/ir';
import { useTranslation } from '../locale/i18n.js';
import { useSystemTimeLocale } from '../locale/system.js';
import { Choice } from '../settings/controls.js';
import { roles, lengthLabel, bands, clamp, type Alignment, type Member } from './sync.js';

export interface SyncTelemetry {
  readonly ppm: number;
  readonly bufferHealth: number;
  readonly lock: 'locked' | 'adapting' | 'warning';
}

export function DSP({
  m,
  telemetry,
  set,
}: {
  m: Alignment;
  telemetry?: SyncTelemetry;
  set: (p: Partial<Member>) => void;
}) {
  const t = useTranslation(),
    s = useSystemTimeLocale();
  const offset = (n: number) => set({ offset: clamp(Math.round(n * 10) / 10, -500, 2000) });
  const tel = telemetry ?? { ppm: 0, bufferHealth: 99, lock: 'locked' as const };
  const lockToken =
    tel.lock === 'locked' ? 'success' : tel.lock === 'adapting' ? 'warning' : 'hueRed';
  const lockLabel =
    tel.lock === 'locked'
      ? t('audioSyncLock')
      : tel.lock === 'adapting'
        ? t('audioSyncAdapt')
        : t('audioSyncWarn');
  return (
    <Section header={t('audioStat', { ms: m.effective.toFixed(1), delay: m.delay.toFixed(1) })}>
      <Row gapPx={8} wrap align="center">
        <Box
          style={{
            layout: { padding: insets(2, 8) },
            corners: corners(10, 'round'),
            material: new SolidMaterial(colorToken(lockToken, 0.22)),
          }}
        >
          <Text size={11} weight={600} style={{ typography: { color: colorToken(lockToken) } }}>
            {lockLabel}
          </Text>
        </Box>
        <Text size={11} tone="secondary">
          {t('audioDriftPpm', { ppm: tel.ppm.toFixed(1) })}
        </Text>
        <Text size={11} tone="secondary">
          {t('audioBuffer', { pct: tel.bufferHealth })}
        </Text>
      </Row>
      <Choice
        label={t('audioRole')}
        items={roles}
        value={m.role}
        select={(role) => set({ role })}
        name={(v) =>
          v === 'stereo'
            ? t('audioStereo')
            : v === 'zone'
              ? t('audioZone')
              : v === 'soundbar'
                ? t('audioBar')
                : v
        }
      />
      <Row gapPx={6}>
        <Box style={{ layout: { flexGrow: 1 } }}>
          <Slider
            label={t('audioDelay')}
            value={m.offset}
            min={-500}
            max={2000}
            step={0.1}
            onChange={offset}
          />
        </Box>
        <Button size="sm" onClick={() => offset(m.offset - 0.1)}>
          −
        </Button>
        <Text size={12}>
          {t('audioMs', { n: m.offset.toFixed(1) })} · {lengthLabel(s, m.offset * 0.343)}
        </Text>
        <Button size="sm" onClick={() => offset(m.offset + 0.1)}>
          +
        </Button>
      </Row>
      <Slider
        label={t('audioTrim')}
        value={m.trim}
        valueLabel={t('audioDb', { n: m.trim.toFixed(1) })}
        min={-24}
        max={12}
        step={0.1}
        onChange={(trim) => set({ trim })}
      />
      <Toggle label={t('audioPhase')} isOn={m.invert} onIsOnChange={(invert) => set({ invert })} />
      <Choice
        label={t('audioMix')}
        value={m.mix}
        items={['stereo', 'mono', 'left', 'right'] as const}
        name={(v) =>
          v === 'stereo' ? t('audioStereo') : v === 'mono' ? '1.0' : v === 'left' ? 'L' : 'R'
        }
        select={(mix) => set({ mix })}
      />
      <Choice
        label={t('audioCross')}
        items={['off', 'highpass', 'lowpass'] as const}
        value={m.filter}
        name={(v) => (v === 'off' ? t('audioOff') : v === 'highpass' ? 'HPF' : 'LPF')}
        select={(filter) => set({ filter })}
      />
      {m.filter !== 'off' && (
        <Slider
          label={t('audioHz', { n: m.hz })}
          value={m.hz}
          min={40}
          max={250}
          onChange={(hz) => set({ hz })}
        />
      )}
      {m.filter !== 'off' && (
        <Choice
          label={t('audioSlope')}
          items={['12', '24']}
          name={(n) => t('audioOctave', { n })}
          value={String(m.slope)}
          select={(s) => set({ slope: s === '12' ? 12 : 24 })}
        />
      )}
      <Toggle
        label={t('audioEq')}
        isOn={m.equalize}
        onIsOnChange={(equalize) => set({ equalize })}
      />
      {m.equalize && (
        <Row gapPx={5}>
          <Button onClick={() => set({ eq: bands.map(() => 0) })}>{t('audioFlat')}</Button>
          <Button onClick={() => set({ eq: [4, 5, 4, 2, 0, 0, 0, 0, 0, 0] })}>
            {t('audioBass')}
          </Button>
        </Row>
      )}
      {m.equalize &&
        bands.map((n, i) => (
          <Slider
            key={i}
            label={t('audioHz', { n })}
            value={m.eq[i]}
            min={-12}
            max={12}
            step={0.5}
            onChange={(v) => set({ eq: m.eq.with(i, v) })}
          />
        ))}
      <Toggle
        label={t('audioNorm')}
        isOn={m.normalize}
        onIsOnChange={(normalize) => set({ normalize })}
      />
      <Box style={{ layout: { height: px(1) } }} />
    </Section>
  );
}
