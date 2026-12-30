/* SPDX-License-Identifier: Apache-2.0 */

import * as React from 'react';
import { resolveColorToCss } from '@kgx/host';
import { colorToken, px, pct, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Canvas,
  Input,
  KgxIcon,
  Picker,
  Row,
  Section,
  Slider,
  Stack,
  Text,
  useKgxUi,
} from '@kgx/ui';
import { useTranslation, useLocalize } from '../locale/i18n.js';
import { usePort } from '../view/context.js';
import { defaults } from './engine.js';
import type { MultiVendorGroupEngine } from './studio.js';

export type StudioProps = { studio: MultiVendorGroupEngine };
const apps = ['clock', 'ambient', 'midi', 'probe'] as const;
const labels = {
  clock: 'audioClockApp',
  ambient: 'audioAmbient',
  midi: 'midiStudio',
  probe: 'audioProbe',
} as const;
export function Meter({ studio, id }: StudioProps & { id: string }) {
  const [value, set] = React.useState({ rms: 0, peak: 0, hold: 0 });
  const { viewport } = useKgxUi();
  React.useEffect(() => {
    const timer = setInterval(
      () => {
        const next = studio.audio.level(id);
        set((x) => (x.peak === next.peak && x.hold === next.hold && x.rms === next.rms ? x : next));
      },
      viewport.reducedMotion ? 200 : 17,
    );
    return () => clearInterval(timer);
  }, [studio, id, viewport.reducedMotion]);
  const size = (n: number) => pct(Math.min(100, Math.max(0, 100 + 32 * Math.log10(n || 1e-6))));
  return (
    <Box
      style={{
        layout: { width: px(72), height: px(9), position: 'relative' },
        material: new SolidMaterial(colorToken('surfaceHover')),
      }}
    >
      {(['peak', 'rms'] as const).map((key, i) => (
        <Box
          key={key}
          style={{
            layout: {
              position: 'absolute',
              inset: { top: px(i * 5), left: px(0) },
              width: size(value[key]),
              height: px(4),
            },
            material: new SolidMaterial(
              colorToken(value[key] > 0.9 ? 'hueRed' : value[key] > 0.6 ? 'warning' : 'success'),
            ),
          }}
        />
      ))}
      {!!value.hold && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: size(value.hold), top: px(0) },
              width: px(1),
              height: px(9),
            },
            material: new SolidMaterial(colorToken('textPrimary')),
          }}
        />
      )}
    </Box>
  );
}
export function Mixer({ studio }: StudioProps) {
  const t = useTranslation(),
    name = useLocalize();
  const { mix } = usePort(studio);
  usePort(studio.cast);
  usePort(studio.sound);
  const options = [
    { label: t('audioDefault'), value: '' },
    ...studio
      .all()
      .filter((d) => d.outputs)
      .map((d) => ({ label: name(d.name), value: d.id })),
  ];
  return (
    <Section header={t('audioMixer')}>
      {apps.map((app) => {
        const m = mix[app] ?? defaults;
        return (
          <Stack key={app} gapPx={5}>
            <Row gapPx={8}>
              <KgxIcon
                name={app === 'clock' ? 'clock' : app === 'midi' ? 'keyboard' : 'music'}
                size={17}
              />
              <Text weight={600} size={13}>
                {t(labels[app])}
              </Text>
              <Meter studio={studio} id={app} />
              <Button
                size="sm"
                variant={m.muted ? 'filled' : 'glass'}
                onClick={() => studio.setMix(app, { muted: !m.muted })}
              >
                {t('audioMute')}
              </Button>
              <Button size="sm" onClick={() => studio.play(studio.audio.audition(app))}>
                {t('audioTest')}
              </Button>
            </Row>
            <Row gapPx={10}>
              <Slider
                style={{ layout: { flexGrow: 1 } }}
                aria-label={t(labels[app])}
                value={m.volume}
                min={0}
                max={1}
                step={0.01}
                onChange={(volume) => studio.setMix(app, { volume })}
              />
              <Picker
                label={t('Output')}
                selection={m.target}
                options={options}
                onSelectionChange={(target) => studio.setMix(app, { target })}
              />
            </Row>
          </Stack>
        );
      })}
    </Section>
  );
}

const PROCS = [
  { id: 'eq', label: 'audioProcEq' as const },
  { id: 'crossover', label: 'audioProcCross' as const },
  { id: 'voice', label: 'audioProcVoice' as const },
  { id: 'sync', label: 'audioProcSync' as const },
] as const;

export function Patchbay({ studio }: StudioProps) {
  const t = useTranslation(),
    localize = useLocalize(),
    { theme } = useKgxUi();
  const { mix, scenes } = usePort(studio);
  const [from, select] = React.useState(''),
    [name, rename] = React.useState('');
  const [enabledProcs, setEnabledProcs] = React.useState<Record<string, boolean>>({
    eq: true,
    crossover: false,
    voice: false,
    sync: true,
  });
  const outputs = studio.all().filter((d) => d.outputs),
    height = Math.max(outputs.length, apps.length, PROCS.length) * 36;
  const wire = resolveColorToCss(colorToken('accent'), theme, false);
  const glowWire = resolveColorToCss(colorToken('success'), theme, false);
  const mutedWire = resolveColorToCss(colorToken('separator'), theme, false);
  const target = (app: string) => outputs.findIndex((d) => d.id === mix[app]?.target);
  const link = (id: string) => {
    if (from) studio.setMix(from, { target: id });
    select('');
  };
  const autoLayout = () => {
    const next: Record<string, (typeof mix)[string]> = {};
    for (const app of apps) next[app] = { ...defaults, ...mix[app], target: '' };
    studio.patch({ mix: next });
    select('');
  };
  return (
    <>
      <Section header={t('audioGraph')} footer={t('audioLink')}>
        <Row gapPx={8} justify="between" align="center">
          <Text size={11} tone="secondary">
            {t('audioProcessing')}
          </Text>
          <Button size="sm" onClick={autoLayout}>
            {t('audioAutoLayout')}
          </Button>
        </Row>
        <Row gapPx={0} align="start">
          <Stack gapPx={0}>
            {apps.map((app) => (
              <Box
                key={app}
                style={{ layout: { height: px(36), justifyContent: 'center', display: 'flex' } }}
              >
                <Box
                  role="button"
                  tabIndex={0}
                  ariaLabel={t(labels[app])}
                  onPress={() => select(app)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') select(app);
                  }}
                  onPointerDownEvent={(e) => {
                    e.setPointerCapture();
                    select(app);
                  }}
                  onPointerUpEvent={(e) => {
                    const i = Math.floor((e.clientY - e.rect.top + 18) / 36) + apps.indexOf(app);
                    if (e.clientX > e.rect.left + e.rect.width + 150 && outputs[i])
                      studio.setMix(app, { target: outputs[i].id });
                  }}
                >
                  <Row gapPx={6}>
                    <Text size={12} weight={from === app ? 700 : 400}>
                      {t(labels[app])}
                    </Text>
                    <KgxIcon name="radio" size={14} />
                  </Row>
                </Box>
              </Box>
            ))}
          </Stack>
          <Box style={{ layout: { width: px(84), height: px(height), position: 'relative' } }}>
            <Canvas
              aria-label={t('audioGraph')}
              width={84}
              height={height}
              onDraw={(ctx) => {
                apps.forEach((app, i) => {
                  const j = target(app);
                  const active = studio.audio.level(app).rms > 0.005;
                  ctx.strokeStyle = active ? glowWire : j >= 0 ? wire : mutedWire;
                  ctx.lineWidth = active ? 3.5 : j >= 0 ? 2.5 : 1.5;
                  const procY = (i % PROCS.length) * 36 + 18;
                  ctx.beginPath();
                  ctx.moveTo(0, i * 36 + 18);
                  ctx.bezierCurveTo(42, i * 36 + 18, 42, procY, 84, procY);
                  ctx.stroke();
                });
              }}
            />
          </Box>
          <Stack gapPx={0}>
            {PROCS.map((proc) => (
              <Box
                key={proc.id}
                style={{ layout: { height: px(36), display: 'flex', alignItems: 'center' } }}
              >
                <Button
                  size="sm"
                  variant={enabledProcs[proc.id] ? 'filled' : 'glass'}
                  onClick={() =>
                    setEnabledProcs((prev) => ({ ...prev, [proc.id]: !prev[proc.id] }))
                  }
                >
                  {t(proc.label)}
                </Button>
              </Box>
            ))}
          </Stack>
          <Box style={{ layout: { width: px(92), height: px(height), position: 'relative' } }}>
            <Canvas
              aria-label={t('audioProcessing')}
              width={92}
              height={height}
              onDraw={(ctx) => {
                apps.forEach((app, i) => {
                  const j = target(app);
                  if (j < 0) return;
                  const active = studio.audio.level(app).rms > 0.005;
                  ctx.strokeStyle = active ? glowWire : wire;
                  ctx.lineWidth = active ? 3.5 : 3;
                  const procY = (i % PROCS.length) * 36 + 18;
                  ctx.beginPath();
                  ctx.moveTo(0, procY);
                  ctx.bezierCurveTo(46, procY, 46, j * 36 + 18, 92, j * 36 + 18);
                  ctx.stroke();
                });
              }}
            />
            {apps.map(
              (app, i) =>
                target(app) >= 0 && (
                  <Box
                    key={app}
                    style={{
                      layout: {
                        position: 'absolute',
                        inset: { left: px(36), top: px(i * 36 + 6) },
                      },
                    }}
                  >
                    <Button
                      size="sm"
                      aria-label={t('audioRemove') + ' ' + t(labels[app])}
                      onClick={() => studio.setMix(app, { target: '' })}
                    >
                      <KgxIcon name="close" size={11} />
                    </Button>
                  </Box>
                ),
            )}
          </Box>
          <Stack gapPx={0}>
            {outputs.map((d) => (
              <Box key={d.id} style={{ layout: { height: px(36) } }}>
                <Button size="sm" onClick={() => link(d.id)}>
                  {localize(d.name)}
                </Button>
              </Box>
            ))}
          </Stack>
        </Row>
        <Row gapPx={6}>
          <Input
            aria-label={t('audioScene')}
            value={name}
            placeholder={t('audioScene')}
            onChange={rename}
          />
          <Button
            disabled={!name.trim()}
            onClick={() => studio.patch({ scenes: { ...scenes, [name]: mix } })}
          >
            {t('audioSave')}
          </Button>
        </Row>
        {Object.keys(scenes).length > 0 && (
          <Picker
            label={t('audioLoad')}
            selection={name}
            options={Object.keys(scenes).map((value) => ({ value, label: value }))}
            onSelectionChange={(id) => {
              rename(id);
              studio.patch({ mix: scenes[id] });
            }}
          />
        )}
      </Section>
      <Mixer studio={studio} />
    </>
  );
}
