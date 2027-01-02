/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { Mixer } from '../audio/mixer.js';
import { AudioTargets, SendMedia } from '../cast/panels.js';
import * as React from 'react';
import { Button, LabeledContent, Section, Slider, Text, Toggle } from '@kgx/ui';
import type { DesktopPorts, DisplayPort } from '../core/ports.js';
import { WISHES } from '../core/wishes.js';
import { usePort } from '../view/context.js';
import { FIRST_UNLOCK } from '../lock/web.js';
import { TintPicker } from '../lock/avatar.js';
import { swatch, SWATCHES } from '../lock/colors.js';
import { useTranslation, type Message } from '../locale/i18n.js';
import { formatSystemNumber, useSystemTimeLocale } from '../locale/system.js';
import type { PageProps } from '../programs/settings.js';
import { Choice } from './controls.js';
import { NavRow } from './navigation.js';
type Props = PageProps & { page: string; go: (id: string) => void };
function Info({ label, value }: { label: Message; value?: string }) {
  const t = useTranslation();
  return (
    <LabeledContent label={t(label)}>
      <Text size={13} tone="secondary">
        {value ?? t('unavailable')}
      </Text>
    </LabeledContent>
  );
}
export function Brightness({ port }: { readonly port: DisplayPort }) {
  const t = useTranslation();
  const { brightness } = usePort(port);
  if (brightness === undefined) return null;
  return (
    <Section>
      <Slider
        label={t('brightness')}
        min={0}
        max={100}
        value={brightness}
        onChange={port.setBrightness}
      />
    </Section>
  );
}
export type AudioPorts = {
  sound: DesktopPorts['sound'];
  cast?: import('../cast/session.js').CastPort;
  studio?: DesktopPorts['studio'];
};
export function SoundPage({ ports }: { ports: AudioPorts }) {
  const t = useTranslation(),
    sound = usePort(ports.sound);
  return (
    <>
      <Section header={t('output')}>
        {ports.cast ? (
          <AudioTargets cast={ports.cast} sound={ports.sound} />
        ) : (
          <Choice
            label={t('sound')}
            value={sound.outputs.find((d) => d.selected)?.id ?? ''}
            items={sound.outputs.map((d) => d.id)}
            name={(id) => sound.outputs.find((d) => d.id === id)?.name ?? id}
            select={ports.sound.select}
          />
        )}
        <Slider
          label={t('volume')}
          value={sound.volume}
          min={0}
          max={100}
          onChange={ports.sound.setVolume}
        />
      </Section>
      {ports.studio && <Mixer studio={ports.studio} />}
      {ports.cast && <SendMedia cast={ports.cast} />}
    </>
  );
}

export function Other({ page, state: { wishes: w }, change, go }: Props) {
  const t = useTranslation();
  const o = w.options;
  const set = (patch: Partial<typeof o>) => change({ wishes: { options: { ...o, ...patch } } });
  const [note, report] = React.useState('');
  const [storage, measure] = React.useState<StorageEstimate>();
  const [camera, permission] = React.useState<PermissionState>();
  const system = useSystemTimeLocale();
  React.useEffect(() => {
    let active = true;
    if (page === 'Storage')
      void globalThis.navigator?.storage
        ?.estimate?.()
        .then((s) => {
          if (active) measure(s);
        })
        .catch(() => report(t('unavailable')));
    if (page === 'Privacy')
      void globalThis.navigator?.permissions
        ?.query({ name: 'camera' as PermissionName })
        .then((s) => {
          if (active) permission(s.state);
        })
        .catch(() => report(t('unavailable')));
    return () => {
      active = false;
    };
  }, [page, t]);
  const mb = (n?: number) =>
    n === undefined
      ? undefined
      : formatSystemNumber(system, n / 1000000, {
          style: 'unit',
          unit: 'megabyte',
          maximumFractionDigits: 1,
        });
  const access = (key: 'opaque' | 'reducedMotion' | 'contrast' | 'accessibility' | 'keyboard') => (
    <Toggle
      label={t(key === 'accessibility' ? 'accessMenu' : key)}
      isOn={w.lock[key]}
      onIsOnChange={(v) => change({ wishes: { lock: { ...w.lock, [key]: v } } })}
    />
  );
  if (page === 'Appearance')
    return (
      <Section>
        <LabeledContent label={t('highlight')}>
          <TintPicker
            colours={SWATCHES}
            value={swatch(o.highlight)}
            change={(highlight) => set({ highlight })}
          />
        </LabeledContent>
        <Choice
          label={t('sidebar')}
          value={o.sidebar}
          items={['small', 'medium', 'large']}
          select={(sidebar) => set({ sidebar })}
          name={(v) => t(v === 'small' ? 'small' : v === 'medium' ? 'medium' : 'large')}
        />
      </Section>
    );
  if (page === 'About') {
    const nav = globalThis.navigator;
    return (
      <Section header="YuzuOS">
        <Info label="version" value="0.1.0-alpha.0" />
        <Info label="host" value={globalThis.location?.hostname} />
        <Info label="browser" value={nav?.userAgent} />
        <Info
          label="Displays"
          value={globalThis.screen ? screen.width + ' × ' + screen.height : undefined}
        />
        <Info
          label="memory"
          value={nav && 'deviceMemory' in nav ? String(nav.deviceMemory) + ' GB' : undefined}
        />
        <Info label="serial" />
      </Section>
    );
  }
  if (page === 'Storage')
    return (
      <Section footer={note}>
        <Info label="used" value={mb(storage?.usage)} />
        <Info label="capacity" value={mb(storage?.quota)} />
      </Section>
    );
  if (page === 'Privacy')
    return (
      <Section footer={t('localPrivacy')}>
        <Info label="cameraPrivacy" value={camera ? t(camera) : undefined} />
        <Info label="encryption" />
        <NavRow id="Biometrics" go={go} />
      </Section>
    );
  if (page === 'Transfer or Reset')
    return (
      <Section footer={t('resetNote')}>
        <Button
          onClick={() => {
            change({ wishes: WISHES });
            report(t('saved'));
          }}
        >
          {t('reset')}
        </Button>
        <Button
          disabled={typeof document === 'undefined'}
          onClick={() => {
            try {
              localStorage.removeItem(FIRST_UNLOCK);
              report(t('saved'));
            } catch {
              report(t('unavailable'));
            }
          }}
        >
          {t('resetLock')}
        </Button>
        {note && <Text role="status">{note}</Text>}
      </Section>
    );
  if (page === 'Accessibility')
    return (
      <>
        <Section header={t('vision')}>
          {access('reducedMotion')}
          {access('opaque')}
          {access('contrast')}
        </Section>
        <Section header={t('motor')}>
          {access('keyboard')}
          <NavRow id="Keyboard" go={go} />
          <NavRow id="Mouse" go={go} />
          <NavRow id="Trackpad" go={go} />
        </Section>
        <Section header={t('login')}>{access('accessibility')}</Section>
      </>
    );
  if (page === 'Focus')
    return (
      <Section>
        <Toggle
          label={t('focus')}
          isOn={w.quiet}
          onIsOnChange={(quiet) => change({ wishes: { quiet } })}
        />
      </Section>
    );
  return (
    <Section>
      <Text size={13} tone="secondary">
        {t('This computer has no fingerprint reader and no camera that tells faces apart.')}
      </Text>
    </Section>
  );
}
