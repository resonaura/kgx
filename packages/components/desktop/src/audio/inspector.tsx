/* SPDX-License-Identifier: Apache-2.0 */

import * as React from 'react';
import {
  Box,
  Button,
  Input,
  KgxIcon,
  Modal,
  Picker,
  Row,
  Section,
  Slider,
  Stack,
  Text,
  Toggle,
} from '@kgx/ui';
import { colorToken, px, SolidMaterial } from '@kgx/ir';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { Choice } from '../settings/controls.js';
import { usePort } from '../view/context.js';
import { standard, type Device, type Profile } from './studio.js';
import { unity, type Strip } from './engine.js';
import { Meter, type StudioProps } from './mixer.js';
import { DSP } from './dsp.js';
import { Wizard } from './wizard.js';

const layouts: Record<string, string[]> = {
  '2.0': ['L', 'R'],
  '2.1': ['L', 'R', 'LFE'],
  '4.0': ['L', 'R', 'Ls', 'Rs'],
  '5.1': ['L', 'R', 'C', 'LFE', 'Ls', 'Rs'],
  '7.1': ['L', 'R', 'C', 'LFE', 'Ls', 'Rs', 'Lrs', 'Rrs'],
  '5.1.2': ['L', 'R', 'C', 'LFE', 'Ls', 'Rs', 'TFL', 'TFR'],
  '7.1.4': ['L', 'R', 'C', 'LFE', 'Ls', 'Rs', 'Lrs', 'Rrs', 'TFL', 'TFR', 'TRL', 'TRR'],
};
type Props = StudioProps & { p: Profile; d: Device; room: () => void };
function Speakers({ studio, p, d, room, close }: Props & { close: () => void }) {
  const t = useTranslation();
  const settings = studio.state().settings[d.id] ?? standard;
  const { layout, map } = settings;
  const count = Math.max(d.outputs, layouts[layout].length);
  const aligned = studio.sync.align(p.members, p.scene);
  return (
    <Modal
      open
      title={t('audioConfig')}
      onOpenChange={close}
      footer={<Button onClick={close}>{t('done')}</Button>}
    >
      <Stack gapPx={6}>
        <Choice
          label={t('audioLayout')}
          items={Object.keys(layouts)}
          value={layout}
          select={(layout) => studio.setDevice(d.id, { layout })}
          name={(x) => x}
        />
        {layouts[layout].map((role, i) => {
          const channel = map[i] ?? i;
          return (
            <Row key={role} gapPx={8}>
              <Picker
                label={role}
                selection={String(channel)}
                options={Array.from({ length: count }, (_, n) => ({
                  value: String(n),
                  label: t('audioChannel', { n: n + 1 }),
                }))}
                onSelectionChange={(v) => {
                  const next = Array.from({ length: count }, (_, j) => map[j] ?? j);
                  next[i] = Number(v);
                  studio.setDevice(d.id, { map: next });
                }}
              />
              <Button
                size="sm"
                onClick={() => studio.play(studio.audio.test(aligned.slice(0, 1), 'pink', channel))}
              >
                {t('audioTest')}
              </Button>
            </Row>
          );
        })}
        <Button onClick={room}>{t('audioCenter')}</Button>
      </Stack>
    </Modal>
  );
}
function Members({ studio, p }: Pick<Props, 'studio' | 'p'>) {
  const t = useTranslation(),
    local = useLocalize(),
    devices = studio.devices();
  let inputs = 0,
    outputs = 0;
  return (
    <Section header={t('audioMembers')}>
      <Row gapPx={3}>
        {p.members.map((m, i) => {
          const d = devices.find((d) => d.id === m.id);
          if (!d) return null;
          const label = [
            d.inputs ? t('audioIn') + ' ' + (inputs + 1) + '–' + (inputs += d.inputs) : '',
            d.outputs ? t('Output') + ' ' + (outputs + 1) + '–' + (outputs += d.outputs) : '',
          ]
            .filter(Boolean)
            .join(' · ');
          return (
            <Stack key={m.id} gapPx={3} style={{ layout: { flexGrow: 1, minWidth: px(0) } }}>
              <Box
                style={{
                  layout: { height: px(6) },
                  material: new SolidMaterial(
                    colorToken((['accent', 'success', 'warning', 'hueRed'] as const)[i % 4]),
                  ),
                }}
              />
              <Text size={11}>{label}</Text>
            </Stack>
          );
        })}
      </Row>
      {!!p.members.length && (
        <Choice
          label={t('audioClock')}
          items={p.members.map((m) => m.id)}
          value={p.master}
          name={(id) => local(devices.find((d) => d.id === id)?.name ?? id)}
          select={(master) => studio.change(p.id, { master })}
        />
      )}
      {devices
        .filter((d) => d.outputs || p.kind === 'aggregate')
        .map((d) => {
          const i = p.members.findIndex((m) => m.id === d.id),
            m = p.members[i];
          return (
            <Row key={d.id} gapPx={9}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Toggle
                  label={local(d.name)}
                  isOn={!!m}
                  onIsOnChange={() => studio.toggle(p.id, d)}
                />
              </Box>
              <Text tone="secondary" size={11}>
                {t('audioIO', { i: d.inputs, o: d.outputs })}
              </Text>
              {m && p.master !== d.id && (
                <Toggle
                  label={t('audioDrift')}
                  isOn={m.drift}
                  onIsOnChange={(drift) =>
                    studio.change(p.id, { members: p.members.with(i, { ...m, drift }) })
                  }
                />
              )}
              {i > 0 && (
                <Button
                  size="sm"
                  aria-label={t('audioMove')}
                  onClick={() =>
                    studio.change(p.id, {
                      members: p.members.with(i, p.members[i - 1]).with(i - 1, m),
                    })
                  }
                >
                  <KgxIcon name="arrow-up" size={13} />
                </Button>
              )}
            </Row>
          );
        })}
    </Section>
  );
}

export function Inspector(props: Props) {
  const { studio, d, p } = props;
  const t = useTranslation(),
    local = useLocalize();
  const [chosen, pick] = React.useState(''),
    [sheet, show] = React.useState(''),
    [input, tab] = React.useState(!d.outputs);
  const state = usePort(studio),
    settings = state.settings[d.id] ?? standard;
  const m =
    studio.sync.align(p.members, p.scene).find((m) => m.id === (chosen || p.master)) ??
    studio.sync.align(p.members, p.scene)[0];
  const channels = Array.from(
    { length: 1 + (input ? d.inputs : d.outputs) },
    (_, i) => settings.strips[i] ?? unity,
  );
  const output = () => {
    if (d.transport === 'virtual') studio.cast.group(d.id);
    else if (d.category) studio.cast.audio(d.id);
    else studio.cast.local(d.id);
  };
  return (
    <>
      <Section header={local(d.name)}>
        {d.transport === 'virtual' && (
          <Input
            aria-label={t('audioName')}
            value={d.name}
            onChange={(name) => studio.change(d.id, { name })}
          />
        )}
        <Row gapPx={6}>
          {!!d.outputs && (
            <Button size="sm" onClick={output}>
              {t('audioUse')}
            </Button>
          )}
          {!!d.inputs && (
            <Button size="sm" onClick={() => studio.patch({ input: d.id })}>
              {t('audioInput')}
            </Button>
          )}
          {!!d.outputs && (
            <Button size="sm" onClick={() => studio.patch({ alerts: d.id })}>
              {t('audioAlerts')}
            </Button>
          )}
        </Row>
        {d.transport === 'virtual' && (
          <Row gapPx={5}>
            <Button size="sm" onClick={() => studio.create(p.kind, d.name + ' 2', p)}>
              {t('audioDuplicate')}
            </Button>
            <Button size="sm" onClick={() => studio.remove(p.id)}>
              {t('audioRemove')}
            </Button>
          </Row>
        )}
        {!!d.outputs && (
          <Row gapPx={8}>
            <Button size="sm" onClick={() => show('speakers')}>
              {t('audioConfig')}
            </Button>
            <Button size="sm" disabled={!m} onClick={() => show('calibrate')}>
              {t('audioCal')}
            </Button>
          </Row>
        )}
      </Section>
      {d.transport === 'virtual' && <Members studio={studio} p={p} />}
      <Section header={t(input ? 'audioIn' : 'Output')}>
        {!!d.inputs && !!d.outputs && (
          <Row>
            <Button onClick={() => tab(true)}>{t('audioIn')}</Button>
            <Button onClick={() => tab(false)}>{t('Output')}</Button>
          </Row>
        )}
        <Choice
          label={t('audioClock')}
          value={settings.clock}
          items={['internal', 'Word Clock', 'S/PDIF', 'Optical', 'PTP IEEE 1588', 'asrc']}
          name={(k) =>
            k === 'internal' ? t('audioInternal') : k === 'asrc' ? t('audioResample') : k
          }
          select={(clock) => studio.setDevice(d.id, { clock })}
        />
        <Choice
          label={t('audioRate')}
          value={String(settings.rate)}
          items={(d.category
            ? [44100, 48000]
            : [44100, 48000, 88200, 96000, 176400, 192000, 384000]
          ).map(String)}
          name={(n) => t('audioHz', { n })}
          select={(n) => studio.setDevice(d.id, { rate: Number(n) })}
        />
        <Choice
          label={t('audioFormat')}
          items={['16', '24', '32', 'float']}
          value={settings.format}
          name={(n) => (n === 'float' ? t('audioFloat') : t('audioBits', { n }))}
          select={(format) => studio.setDevice(d.id, { format })}
        />
        {channels.map((c, i) => {
          const update = (patch: Partial<Strip>) =>
            studio.setDevice(d.id, { strips: channels.with(i, { ...c, ...patch }) });
          return (
            <Row key={i} gapPx={5}>
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Slider
                  label={i ? t('audioChannel', { n: i }) : t('audioMaster')}
                  min={0}
                  max={1}
                  step={0.01}
                  value={c.level}
                  onChange={(level) => update({ level })}
                />
              </Box>
              <Text size={11}>
                {c.level.toFixed(2)} ·{' '}
                {t('audioDb', { n: c.level ? (20 * Math.log10(c.level)).toFixed(1) : '−∞' })}
              </Text>
              <Meter studio={studio} id={d.id} />
              {(['mute', 'solo', 'thru'] as const).map((k, j) => (
                <Button
                  key={k}
                  size="sm"
                  aria-label={t((['audioMute', 'audioSolo', 'audioThru'] as const)[j])}
                  variant={c[k] ? 'filled' : 'glass'}
                  onClick={() => update({ [k]: !c[k] })}
                >
                  {['M', 'S', '↪'][j]}
                </Button>
              ))}
            </Row>
          );
        })}
      </Section>
      {m && !!d.outputs && (
        <>
          <Section>
            <Choice
              label={t('audioDevice')}
              items={p.members.map((x) => x.id)}
              name={(id) => local(studio.devices().find((d) => d.id === id)?.name ?? id)}
              value={m.id}
              select={pick}
            />
            <Button onClick={() => studio.play(studio.audio.test([m]))}>{t('audioTest')}</Button>
          </Section>
          <DSP
            m={m}
            telemetry={studio.sync.telemetry(m.id)}
            set={(patch) =>
              studio.editMembers(
                p,
                p.members.map((x) => (x.id === m.id ? { ...x, ...patch } : x)),
              )
            }
          />
        </>
      )}
      {sheet === 'speakers' && <Speakers {...props} close={() => show('')} />}
      {sheet === 'calibrate' && <Wizard studio={studio} p={p} close={() => show('')} />}
    </>
  );
}
