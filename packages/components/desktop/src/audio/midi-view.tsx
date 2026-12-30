/* SPDX-License-Identifier: Apache-2.0 */

import * as React from 'react';
import { colorToken, px } from '@kgx/ir';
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
import { useTranslation } from '../locale/i18n.js';
import { usePort } from '../view/context.js';
import { Choice } from '../settings/controls.js';
import {
  type MidiStudio,
  setting,
  packetInfo,
  types,
  type MidiPort,
  type MidiSettings,
} from './midi.js';
import { MidiBluetoothModal, MidiNetworkModal, MidiPatchCanvas } from './midi-network.js';
import type { StudioProps } from './mixer.js';
function Properties({
  port,
  midi,
  close,
}: {
  port: MidiPort;
  midi: MidiStudio;
  close: () => void;
}) {
  const t = useTranslation(),
    { config } = usePort(midi);
  const s = config.settings[port.id] ?? setting;
  const set = (change: Partial<MidiSettings>) =>
    midi.config({ settings: { ...config.settings, [port.id]: { ...s, ...change } } });
  return (
    <Modal
      open
      title={port.name}
      onOpenChange={close}
      footer={<Button onClick={close}>{t('done')}</Button>}
    >
      <Stack gapPx={6}>
        {port.kind === 'iac' && (
          <Input
            aria-label={t('midiName')}
            value={port.name}
            onChange={(name) =>
              midi.config({
                buses: config.buses.map((b) => (b.id === port.id ? { ...b, name } : b)),
              })
            }
          />
        )}
        {port.manufacturer && (
          <Text>
            {port.manufacturer} {port.model}
          </Text>
        )}
        <Row gapPx={6}>
          {(['keyboard', 'music', 'radio', 'sliders'] as const).map((icon) => (
            <Button key={icon} aria-label={t('midiIcon')} onClick={() => set({ icon })}>
              <KgxIcon name={icon} size={18} />
            </Button>
          ))}
          {(['accent', 'success', 'warning'] as const).map((tag) => (
            <Button key={tag} aria-label={t('midiColour')} onClick={() => set({ tag })}>
              <KgxIcon name="circle" color={colorToken(tag)} size={17} />
            </Button>
          ))}
        </Row>
        {(['rx', 'tx'] as const).map((k) => (
          <Stack key={k} gapPx={3}>
            <Text>{t(k === 'rx' ? 'midiRead' : 'midiWrite')}</Text>
            {[0, 8].map((base) => (
              <Row key={base} gapPx={3}>
                {Array.from({ length: 8 }, (_, i) => i + base).map((n) => (
                  <Button
                    size="sm"
                    variant={s[k] & (1 << n) ? 'filled' : 'glass'}
                    key={n}
                    onClick={() => set({ [k]: s[k] ^ (1 << n) })}
                  >
                    {n + 1}
                  </Button>
                ))}
              </Row>
            ))}
          </Stack>
        ))}
        <Toggle
          label={t('midiClock') + ' · ' + t('midiRead')}
          isOn={s.clockIn}
          onIsOnChange={(clockIn) => set({ clockIn })}
        />
        <Toggle
          label={t('midiClock') + ' · ' + t('midiWrite')}
          isOn={s.clockOut}
          onIsOnChange={(clockOut) => set({ clockOut })}
        />
        <Toggle label={t('midiSysex')} isOn={s.sysex} onIsOnChange={(sysex) => set({ sysex })} />
        <Toggle label="MTC" isOn={s.mtc} onIsOnChange={(mtc) => set({ mtc })} />
      </Stack>
    </Modal>
  );
}
export function MidiView({ studio, midi }: { midi: MidiStudio } & StudioProps) {
  const t = useTranslation();
  const { hardware, config, log, error, enabled, paused, live } = usePort(midi);
  const [name, rename] = React.useState(''),
    [test, toggle] = React.useState(false),
    [from, select] = React.useState(''),
    [details, inspect] = React.useState('');
  const [bpm, tempo] = React.useState(120),
    [target, choose] = React.useState(''),
    [open, show] = React.useState(true);
  const [filter, setFilter] = React.useState(''),
    [channel, setChannel] = React.useState('');
  const [active, activate] = React.useState('midiDefault'),
    saved = { current: midi.saved };
  const [demo, setDemo] = React.useState(true);
  const [sheet, setSheet] = React.useState<'network' | 'ble' | null>(null);
  const previous = React.useRef(0);
  const [, tick] = React.useState(0);

  React.useEffect(() => {
    const timer = setTimeout(() => tick(Date.now()), 180);
    return () => clearTimeout(timer);
  }, [live]);
  const controllers: MidiPort[] =
    demo && !hardware.length
      ? ['midiKeyboard', 'midiPad'].map((id) => ({
          id,
          kind: 'demo',
          name: t(id as 'midiKeyboard' | 'midiPad'),
          source: true,
          destination: false,
        }))
      : [];
  const ports = [
    ...controllers,
    ...hardware,
    ...midi.virtualPorts(),
    ...(enabled ? config.buses : []),
  ];
  const label = (id: string) => ports.find((p) => p.id === id)?.name ?? id;
  const selected = ports.find((p) => p.id === details);
  const chime = () => studio.play(studio.audio.audition('midi', true));
  React.useEffect(() => {
    midi.onNote = test ? () => studio.play(studio.audio.audition('midi', true)) : undefined;
    return () => {
      midi.onNote = undefined;
    };
  }, [midi, studio, test]);
  const hit = (p: MidiPort, source: boolean) => {
    if (test) {
      midi.chord(p.id);
      if (p.kind === 'demo' || p.kind === 'iac') chime();
      return;
    }
    if (source) select(p.id);
    else if (from) {
      midi.link(from, p.id);
      select('');
    }
  };
  const dest = ports.filter((p) => p.destination);
  const out = target || dest[0]?.id;
  const [newScene, type] = React.useState('');
  const scenes = ['midiDefault', 'midiLive', 'midiHome'] as const;
  return (
    <>
      <Section header={t('midiStudio')} footer={t('midiGuide')}>
        <Row gapPx={8}>
          <Picker
            label={t('midiConfig')}
            selection={active}
            options={[...new Set([...scenes, ...saved.current.keys()])].map((value) => ({
              value,
              label: scenes.find((k) => k === value) ? t(value as (typeof scenes)[number]) : value,
            }))}
            onSelectionChange={(id) => {
              saved.current.set(active, config);
              activate(id);
              midi.config(saved.current.get(id) ?? { settings: {}, links: [], buses: [] });
            }}
          />
          <Input size="sm" placeholder={t('midiConfig')} value={newScene} onChange={type} />
          <Button
            size="sm"
            disabled={!newScene.trim()}
            onClick={() => {
              saved.current.set(newScene, config);
              activate(newScene);
              type('');
            }}
          >
            {t('audioSave')}
          </Button>
          <Button
            size="sm"
            disabled={scenes.some((n) => n === active)}
            onClick={() => {
              saved.current.delete(active);
              activate('midiDefault');
              midi.config(
                saved.current.get('midiDefault') ?? { settings: {}, links: [], buses: [] },
              );
            }}
          >
            {t('audioRemove')}
          </Button>
        </Row>
        <Row gapPx={8} wrap>
          <Button size="sm" onClick={() => void midi.scan()}>
            {t('midiScan')}
          </Button>
          <Button size="sm" onClick={() => setSheet('network')}>
            {t('midiNet')}
          </Button>
          <Button size="sm" onClick={() => setSheet('ble')}>
            {t('midiBluetooth')}
          </Button>
          <Toggle label={t('midiDemo')} isOn={demo} onIsOnChange={setDemo} />
          <Toggle label={t('midiTest')} isOn={test} onIsOnChange={toggle} />
        </Row>
        {error && <Text role="alert">{t('midiAccess')}</Text>}
        <Toggle
          label={t('midiIac')}
          isOn={enabled}
          onIsOnChange={(enabled) => midi.patch({ enabled })}
        />
        <Row gapPx={8}>
          <Input
            aria-label={t('midiName')}
            value={name}
            onChange={rename}
            placeholder={t('midiBus', { n: config.buses.length + 1 })}
          />
          <Button
            disabled={!enabled}
            onClick={() => {
              const p = midi.add(name.trim() || t('midiBus', { n: config.buses.length + 1 }));
              choose(p.id);
              rename('');
            }}
          >
            {t('midiAdd')}
          </Button>
        </Row>
        {!ports.length && <Text>{t('midiOffline')}</Text>}
        {ports.map((p, i) => {
          const opt = config.settings[p.id] ?? setting;
          return (
            <Row key={p.id} gapPx={9}>
              <KgxIcon
                name={opt.icon}
                size={24}
                color={colorToken(Date.now() - live[p.id] < 160 ? 'success' : opt.tag)}
              />
              <Box style={{ layout: { flexGrow: 1 } }}>
                <Text weight={600}>{p.name}</Text>
              </Box>
              {p.source && (
                <Box
                  role="button"
                  tabIndex={0}
                  ariaLabel={t('midiFrom') + ' ' + p.name}
                  onPress={() => hit(p, true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') hit(p, true);
                  }}
                  onPointerDownEvent={(e) => e.setPointerCapture()}
                  onPointerUpEvent={(e) => {
                    const other =
                      ports[i + Math.round((e.clientY - e.rect.top - e.rect.height / 2) / 40)];
                    if (!test && other?.destination) midi.link(p.id, other.id);
                  }}
                >
                  <Text weight={from === p.id ? 700 : 400}>{t('midiFrom')} ▷</Text>
                </Box>
              )}
              {p.destination && (
                <Button
                  size="sm"
                  aria-label={t('midiTo') + ' ' + p.name}
                  onClick={() => hit(p, false)}
                >
                  ◁ {t('midiTo')}
                </Button>
              )}
              <Button
                size="sm"
                aria-label={t('midiDetail') + ' ' + p.name}
                onClick={() => inspect(p.id)}
              >
                <KgxIcon name="info" size={14} />
              </Button>
            </Row>
          );
        })}
        <MidiPatchCanvas ports={ports} links={config.links} live={live} />
        {config.links.map(([a, b]) => (
          <Button key={a + b} onClick={() => midi.link(a, b)}>
            {label(a)} → {label(b)} ×
          </Button>
        ))}
      </Section>
      {!!out && (
        <Section header={t('midiClock')}>
          <Choice
            label={t('midiPort')}
            items={dest.map((p) => p.id)}
            value={out}
            name={label}
            select={choose}
          />
          <Slider
            label={t('midiBpm', { n: bpm })}
            min={20}
            max={300}
            value={bpm}
            onChange={tempo}
          />
          <Row gapPx={6}>
            <Button
              onClick={() => {
                const now = Date.now(),
                  delta = now - previous.current;
                previous.current = now;
                if (delta >= 200 && delta <= 3000) tempo(Math.round(60000 / delta));
              }}
            >
              {t('midiTap')}
            </Button>
            {(['start', 'stop', 'continue'] as const).map((v, i) => (
              <Button key={v} onClick={() => midi.clock(out, bpm, v)}>
                {t((['midiStart', 'midiStop', 'midiContinue'] as const)[i])}
              </Button>
            ))}
          </Row>
        </Section>
      )}
      <Section>
        <Row gapPx={8}>
          <Button onClick={() => show(!open)}>{t('midiLog')}</Button>
          <Button onClick={() => midi.patch({ paused: !paused })}>
            {t(paused ? 'midiContinue' : 'castPause')}
          </Button>
          <Button onClick={() => midi.patch({ log: [] })}>{t('midiClear')}</Button>
        </Row>
        {open && (
          <Row gapPx={6}>
            <Choice
              label={t('midiKind')}
              items={
                [
                  '',
                  ...new Set([...types, 'midiClock', 'midiSysex', 'midiTransport'] as const),
                ] as const
              }
              value={filter}
              select={setFilter}
              name={(v) => (v ? t(v as ReturnType<typeof packetInfo>['type']) : t('midiAll'))}
            />
            <Choice
              label={t('audioChannels')}
              items={['', ...Array.from({ length: 16 }, (_, i) => String(i + 1))]}
              value={channel}
              select={setChannel}
              name={(v) => v || t('midiAll')}
            />
          </Row>
        )}
        {open && (
          <Stack gapPx={2} style={{ layout: { height: px(152), overflow: 'scroll' } }}>
            {log.map(({ time, data, direction, port }, i) => {
              const info = packetInfo(data);
              if ((filter && filter !== info.type) || (channel && Number(channel) !== info.channel))
                return null;
              return (
                <Text key={i} size={11}>
                  {new Date(time).toISOString().slice(11, 23)} · {label(port)} ·{' '}
                  {t(direction === 'in' ? 'midiTo' : 'midiFrom')} {info.channel || ''} ·{' '}
                  {t(info.type)} {info.note} · {info.hex}
                </Text>
              );
            })}
          </Stack>
        )}
      </Section>
      {selected && <Properties midi={midi} port={selected} close={() => inspect('')} />}
      {sheet === 'network' && <MidiNetworkModal midi={midi} close={() => setSheet(null)} />}
      {sheet === 'ble' && <MidiBluetoothModal midi={midi} close={() => setSheet(null)} />}
    </>
  );
}
