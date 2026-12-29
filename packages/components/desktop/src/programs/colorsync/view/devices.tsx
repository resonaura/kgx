/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { Box, Button, ScrollView, Select, Text } from '@kgx/ui';
import { DEVICE_KINDS, type ColorDevice } from '../../../core/icc/port.js';
import { useTranslation } from '../../../locale/i18n.js';
import { DEVICE_NAMES } from '../names.js';
import type { ColorSession } from '../session.js';
import { Fact, Leaf, LINE, Note, PILE, Side, useColors, useLook } from './parts.js';

/** What a device puts out: paper has inks, and all the others light. */
const fits = (device: ColorDevice, kind: string, space: string): boolean =>
  device.kind === 'printer' ? kind === 'prtr' : space !== 'CMYK' && kind !== 'prtr';

function Card({
  session,
  device,
}: {
  readonly session: ColorSession;
  readonly device: ColorDevice;
}): React.ReactElement {
  const t = useTranslation();
  const { profiles } = useColors(session);
  const { trouble } = useLook(session);
  const factory = session.entry(device.factory);
  const current = session.entry(device.current);
  const choices = profiles.filter(
    (one) => one.id === device.current || fits(device, one.class, one.space),
  );
  return (
    <ScrollView
      style={{
        layout: { flexGrow: 1, width: px(0), height: pct(100), padding: insets(4, 18, 20, 18) },
      }}
    >
      <Box style={{ layout: { ...PILE, gap: px(12), width: pct(100) } }}>
        <Text size={17} weight={700}>
          {device.name}
        </Text>
        {device.model !== undefined && <Fact name={t('Model')}>{device.model}</Fact>}
        <Fact name={t('Factory Profile')}>{factory?.name ?? t('None')}</Fact>
        <Box style={{ layout: { ...LINE, gap: px(10), width: pct(100) } }}>
          <Text
            size={12}
            tone="muted"
            style={{ layout: { width: px(120), flexShrink: 0 }, typography: { align: 'right' } }}
          >
            {t('Current Profile')}
          </Text>
          <Select<string>
            size="sm"
            aria-label={t('Current Profile')}
            value={device.current}
            placeholder={t('None')}
            items={choices.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={(next) => session.attempt(() => session.port.assign(device.id, next))}
          />
        </Box>
        <Box style={{ layout: { ...LINE, gap: px(8), padding: insets(0, 0, 0, 130) } }}>
          <Button
            size="sm"
            disabled={!device.factory || device.factory === device.current}
            onClick={() => session.attempt(() => session.port.assign(device.id, null))}
          >
            {t('Set to Factory')}
          </Button>
          <Button
            size="sm"
            disabled={!current}
            onClick={() => {
              if (!current) return;
              session.select(current.id);
              session.set({ tab: 'profiles' });
            }}
          >
            {t('Show Profile')}
          </Button>
        </Box>
        {trouble !== null && <Note said={trouble} />}
      </Box>
    </ScrollView>
  );
}

/** What the computer shows, prints and takes in colours with, and the profile of each. */
export function Devices({
  session,
  width,
}: {
  readonly session: ColorSession;
  readonly width: number;
}): React.ReactElement {
  const t = useTranslation();
  useLook(session);
  const { devices } = useColors(session);
  const { device } = session;
  return (
    <Box
      style={{ layout: { display: 'flex', direction: 'row', width: pct(100), height: pct(100) } }}
    >
      <Side width={Math.min(230, Math.round(width * 0.36))} label={t('Devices')}>
        {DEVICE_KINDS.map((kind) => {
          const own = devices.filter((one) => one.kind === kind);
          return (
            <Box
              key={kind}
              style={{ layout: { ...PILE, width: pct(100), padding: insets(0, 0, 8, 0) } }}
            >
              <Text
                size={11.5}
                weight={600}
                tone="muted"
                style={{ layout: { padding: insets(6, 8) } }}
              >
                {t(DEVICE_NAMES[kind])}
              </Text>
              {own.map(({ id, name }) => (
                <Leaf
                  key={id}
                  label={name}
                  indent={10}
                  on={id === device?.id}
                  select={() => session.set({ device: id, trouble: null })}
                />
              ))}
              {own.length === 0 && (
                <Text size={12} tone="muted" style={{ layout: { padding: insets(2, 10) } }}>
                  {t('None')}
                </Text>
              )}
            </Box>
          );
        })}
      </Side>
      {device ? (
        <Card session={session} device={device} />
      ) : (
        <Note said={t('No devices have a color profile here.')} />
      )}
    </Box>
  );
}
