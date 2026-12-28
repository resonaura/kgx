/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, px, corners, SolidMaterial } from '@kgx/ir';
import { Box, Button, LabeledContent, Row, Section, Slider, Text, Toggle } from '@kgx/ui';
import type { DesktopPorts } from '../core/ports.js';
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
function Levels({ value }: { value: number }) {
  const [samples, record] = React.useState([value]);
  React.useEffect(() => {
    record((prev) => [...prev.slice(-35), value]);
  }, [value]);
  return (
    <Row gapPx={3} align="end" style={{ layout: { height: px(74) } }}>
      {samples.map((n, i) => (
        <Box
          key={i}
          style={{
            layout: { width: px(9), height: px(Math.max(1, n * 0.7)) },
            material: new SolidMaterial(colorToken('success')),
            corners: corners(3, 'round'),
          }}
        />
      ))}
    </Row>
  );
}
export function DevicePage({ ports, page }: Props & { ports: DesktopPorts }) {
  const t = useTranslation();
  const wifi = usePort(ports.wifi),
    bt = usePort(ports.bluetooth),
    battery = usePort(ports.battery),
    sound = usePort(ports.sound),
    display = usePort(ports.display);
  if (page === 'Wi-Fi')
    return (
      <>
        <Section>
          <Toggle
            label={t('wifi')}
            isOn={wifi.enabled}
            isDisabled={!wifi.available}
            onIsOnChange={ports.wifi.enable}
          />
        </Section>
        {wifi.enabled &&
          (['connected', 'known', 'nearby'] as const).map((kind) => {
            const networks = wifi.networks.filter(
              (n) => (n.connected ? 'connected' : n.known ? 'known' : 'nearby') === kind,
            );
            return (
              networks.length > 0 && (
                <Section key={kind} header={t(kind)}>
                  {networks.map((n) => (
                    <LabeledContent key={n.id} label={n.name}>
                      <Button
                        size="sm"
                        disabled={n.connected}
                        onClick={() => ports.wifi.connect(n.id)}
                      >
                        {(n.connected ? '✓  ' : '') + n.strength + '%'}
                      </Button>
                    </LabeledContent>
                  ))}
                </Section>
              )
            );
          })}
      </>
    );
  if (page === 'Bluetooth')
    return (
      <>
        <Section>
          <Toggle
            label={t('bluetooth')}
            isOn={bt.enabled}
            isDisabled={!bt.available}
            onIsOnChange={ports.bluetooth.enable}
          />
        </Section>
        {bt.enabled &&
          [true, false].map((on) => (
            <Section key={String(on)} header={t(on ? 'connected' : 'nearby')}>
              {bt.devices
                .filter((d) => Boolean(d.connected) === on)
                .map((d) => (
                  <Toggle
                    key={d.id}
                    label={d.name}
                    isOn={on}
                    onIsOnChange={(v) => ports.bluetooth.connect(d.id, v)}
                  />
                ))}
            </Section>
          ))}
      </>
    );
  if (page === 'Network')
    return (
      <Section header={t('interfaces')}>
        <Info
          label="wifi"
          value={wifi.enabled ? wifi.networks.find((n) => n.connected)?.name : t('off')}
        />
        <Info
          label="bluetooth"
          value={
            bt.enabled
              ? bt.devices
                  .filter((d) => d.connected)
                  .map((d) => d.name)
                  .join(', ') || t('off')
              : t('off')
          }
        />
      </Section>
    );
  if (page === 'Battery')
    return battery.available ? (
      <>
        <Section header={t('history')}>
          <Info label="battery" value={Math.round(battery.level) + '%'} />
          <Info
            label="powerSource"
            value={t(battery.plugged || battery.charging ? 'powerAdapter' : 'battery')}
          />
          {(battery.plugged || battery.charging) && (
            <Info
              label="powerState"
              value={t(
                battery.charging ? 'charging' : battery.level >= 100 ? 'charged' : 'notCharging',
              )}
            />
          )}
          <Levels value={battery.level} />
        </Section>
        <Section>
          <Toggle
            label={t('lowPower')}
            isOn={!!battery.lowPower}
            isDisabled={battery.lowPower === undefined}
            onIsOnChange={ports.battery.setLowPower}
          />
          <Info label="health" />
        </Section>
      </>
    ) : (
      <Text>{t('unavailable')}</Text>
    );
  if (page === 'Displays')
    return (
      <Section>
        <Slider
          label={t('brightness')}
          min={0}
          max={100}
          value={display.brightness ?? 0}
          onChange={ports.display.setBrightness}
        />
      </Section>
    );
  return (
    <>
      <Section header={t('output')}>
        <Choice
          label={t('sound')}
          value={sound.outputs.find((d) => d.selected)?.id ?? ''}
          items={sound.outputs.map((d) => d.id)}
          name={(id) => sound.outputs.find((d) => d.id === id)?.name ?? id}
          select={ports.sound.select}
        />
        <Slider
          label={t('volume')}
          value={sound.volume}
          min={0}
          max={100}
          onChange={ports.sound.setVolume}
        />
      </Section>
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
      <Text>{t('unavailable')}</Text>
    </Section>
  );
}
