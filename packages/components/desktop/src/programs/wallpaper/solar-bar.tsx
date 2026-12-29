/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useTranslation, useLocalize, type Message } from '../../locale/i18n.js';
import * as React from 'react';
import { colorToken, corners, GradientMaterial, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  computeSolarState,
  formatSolarMinutes,
  KgxIcon,
  Row,
  Section,
  Slider,
  SOLAR_PHASE_LABELS,
  Stack,
  Text,
  type SolarSchedule,
  type SolarState,
} from '@kgx/ui';

export interface SolarPreviewBarProps {
  readonly solar: SolarSchedule;
  readonly onChange: (patch: Partial<SolarSchedule>) => void;
  /** Compact header hint explaining what is driven by solar time. */
  readonly subtitle?: string;
}

const SKY_TRACK = new GradientMaterial(
  [
    { offset: 0, color: colorToken('shadow', 1) },
    { offset: 0.22, color: colorToken('hueViolet') },
    { offset: 0.3, color: colorToken('hueOrange') },
    { offset: 0.5, color: colorToken('hueBlue') },
    { offset: 0.72, color: colorToken('hueOrange') },
    { offset: 0.82, color: colorToken('hueViolet') },
    { offset: 1, color: colorToken('shadow', 1) },
  ],
  90,
);

const QUICK_MOMENTS = (state: SolarState) =>
  [
    { id: 'sunrise', label: 'Sunrise', minutes: Math.round(state.sunriseMinutes) },
    { id: 'noon', label: 'Noon', minutes: 12 * 60 },
    { id: 'sunset', label: 'Sunset', minutes: Math.round(state.sunsetMinutes) },
    { id: 'midnight', label: 'Night', minutes: 23 * 60 },
  ] satisfies readonly { id: string; label: Message; minutes: number }[];

/**
 * Interactive 24-hour solar arc + live time scrubber so users can see sunrise/sunset timing
 * and scrub through Dawn -> Noon -> Golden Hour -> Midnight live across the desktop.
 */
export function SolarPreviewBar({
  solar,
  onChange,
  subtitle,
}: SolarPreviewBarProps): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();

  const state = React.useMemo(() => computeSolarState(new Date(), solar), [solar]);
  const previewing = typeof solar.previewMinutes === 'number';
  const progressPct = Math.max(2, Math.min(98, (state.minutes / 1440) * 100));
  const sunrisePct = Math.max(0, Math.min(100, (state.sunriseMinutes / 1440) * 100));
  const sunsetPct = Math.max(0, Math.min(100, (state.sunsetMinutes / 1440) * 100));

  return (
    <Section
      header={t('Solar Cycle')}
      footer={
        subtitle ??
        t(
          'Scrubbing previews sunrise, daylight, golden hour, and night transitions live across your desktop.',
        )
      }
    >
      <Stack gapPx={10} style={{ layout: { padding: insets(8, 12) } }}>
        <Row style={{ layout: { alignItems: 'center', justifyContent: 'between', gap: px(8) } }}>
          <Row gapPx={8} style={{ layout: { alignItems: 'center' } }}>
            <KgxIcon
              name={state.isDark ? 'moon' : 'sun'}
              size={15}
              color={colorToken(state.isDark ? 'accent' : 'hueAmber')}
            />
            <Text tone="primary" size={13} weight={600}>
              {SOLAR_PHASE_LABELS[state.phase]} · {formatSolarMinutes(state.minutes)}
            </Text>
            {previewing && (
              <Box
                style={{
                  layout: { padding: insets(1, 6) },
                  corners: corners(6, 'round'),
                  material: new SolidMaterial(colorToken('accent')),
                }}
              >
                <Text
                  size={10}
                  weight={600}
                  style={{ typography: { color: colorToken('infoForeground') } }}
                >
                  {t('PREVIEW')}
                </Text>
              </Box>
            )}
          </Row>
          <Text tone="secondary" size={12}>
            {t('Sunrise {sunrise} · Sunset {sunset}', {
              sunrise: formatSolarMinutes(state.sunriseMinutes),
              sunset: formatSolarMinutes(state.sunsetMinutes),
            })}
          </Text>
        </Row>

        {/* Visual 24-hour sky bar with sunrise, sunset and current sun/moon markers */}
        <Box
          ariaHidden
          style={{
            layout: { position: 'relative', height: px(12), width: pct(100) },
            corners: corners(6, 'round'),
            material: SKY_TRACK,
            border: { width: 0.75, style: 'solid', color: colorToken('infoForeground', 0.22) },
          }}
        >
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: pct(sunrisePct), top: px(1), bottom: px(1) },
                width: px(1.5),
              },
              material: new SolidMaterial(colorToken('hueYellow', 0.85)),
            }}
          />
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: pct(sunsetPct), top: px(1), bottom: px(1) },
                width: px(1.5),
              },
              material: new SolidMaterial(colorToken('hueOrange', 0.85)),
            }}
          />
          <Box
            style={{
              layout: {
                position: 'absolute',
                inset: { left: pct(progressPct), top: px(-2) },
                width: px(16),
                height: px(16),
              },
              transform: { translateX: -8 },
              corners: corners(8, 'round'),
              material: new SolidMaterial(colorToken('infoForeground')),
              border: { width: 2, style: 'solid', color: colorToken('accent') },
              shadows: [
                { offsetX: 0, offsetY: 1, blurRadius: 4, color: colorToken('shadow', 0.4) },
              ],
            }}
          />
        </Box>

        <Slider
          label={t('Time of Day')}
          min={0}
          max={1435}
          step={5}
          value={Math.round(state.minutes / 5) * 5}
          minLabel="00:00"
          maxLabel="24:00"
          onChange={(minutes) => onChange({ previewMinutes: minutes })}
        />

        <Row gapPx={6} style={{ layout: { wrap: 'wrap', alignItems: 'center' } }}>
          <Button
            size="sm"
            variant={!previewing ? 'primary' : 'secondary'}
            onClick={() => onChange({ previewMinutes: null })}
          >
            {t('Live Clock')}
          </Button>
          {QUICK_MOMENTS(state).map((moment) => (
            <Button
              key={moment.id}
              size="sm"
              variant="secondary"
              onClick={() => onChange({ previewMinutes: moment.minutes })}
            >
              {localize(moment.label)}
            </Button>
          ))}
        </Row>
      </Stack>
    </Section>
  );
}
