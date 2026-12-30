/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, transparentColor } from '@kgx/ir';
import { DeviceIcon, VolumeIcon } from '@kgx/shell';
import {
  Box,
  Button,
  Form,
  KgxIcon,
  Pressable,
  Row,
  SegmentedControl,
  SidebarLayout,
  Stack,
  Text,
  WindowControls,
  WINDOW_HEADER_HEIGHT,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useLocalize, useTranslation } from '../locale/i18n.js';
import { usePort } from '../view/context.js';
import { BARE, useBackdrop } from '../programs/files.js';
import { useWindowKeys } from '../programs/keys.js';
import type { ProgramWindow } from '../programs/host.js';
import { CategorySymbol } from '../cast/targets.js';
import { Inspector } from './inspector.js';
import { kinds, type Device } from './studio.js';
import { Patchbay, type StudioProps } from './mixer.js';
import { Room } from './room.js';
import { MidiView } from './midi-view.js';
import { MidiStudio, type MidiEngineAdapter } from './midi.js';

const SIDEBAR_WIDTH = 264;
const tabs = ['audioDevices', 'audioCenter', 'audioGraph', 'midiStudio'] as const;
type Tab = (typeof tabs)[number];
const names = {
  aggregate: 'audioAggregate',
  group: 'audioGroup',
  center: 'audioCenter',
  loopback: 'audioLoop',
} as const;

function DeviceBadge({
  item,
  selected,
}: {
  readonly item: Device;
  readonly selected: boolean;
}): React.ReactElement {
  const virtual = item.transport === 'virtual';
  const hay = `${item.id} ${item.name}`.toLowerCase();
  const isHeadphones = /headphone|airpod|earbud|headset|наушник/.test(hay);
  const isMicOnly = item.inputs > 0 && item.outputs === 0;
  const fg = selected
    ? colorToken('accentForeground')
    : virtual
      ? colorToken('accentForeground')
      : colorToken('textPrimary');
  const bg = selected
    ? colorToken('accentForeground', 0.22)
    : virtual
      ? colorToken('accent')
      : colorToken('surfaceSecondary');

  return (
    <Box
      ariaHidden
      style={{
        layout: {
          width: px(32),
          height: px(32),
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        },
        corners: corners(virtual ? 8 : 16, virtual ? 'superellipse' : 'round'),
        material: new SolidMaterial(bg),
        border: selected
          ? undefined
          : { width: 1, style: 'solid', color: colorToken('borderSubtle') },
      }}
    >
      {item.category ? (
        <Box style={{ typography: { color: fg } }}>
          <CategorySymbol category={item.category} size={17} />
        </Box>
      ) : virtual ? (
        <KgxIcon name="radio" size={17} color={fg} />
      ) : isMicOnly ? (
        <KgxIcon name="mic" size={17} color={fg} />
      ) : isHeadphones ? (
        <Box style={{ typography: { color: fg } }}>
          <DeviceIcon kind="headphones" size={17} />
        </Box>
      ) : (
        <Box style={{ typography: { color: fg } }}>
          <VolumeIcon level={85} size={17} />
        </Box>
      )}
    </Box>
  );
}

export function AudioSetup({
  studio,
  window,
  low = false,
  midi,
}: { window: ProgramWindow; low?: boolean; midi?: MidiEngineAdapter } & StudioProps) {
  const t = useTranslation(),
    local = useLocalize();
  const [controller] = React.useState(() => new MidiStudio(midi));
  React.useEffect(() => () => controller.dispose(), [controller]);
  const [tab, show] = React.useState<Tab>(tabs[0]);
  const [adding, add] = React.useState(false);
  const state = usePort(studio),
    cast = usePort(studio.cast),
    sound = usePort(studio.sound);
  const devices = studio.all(),
    d = devices.find((x) => x.id === state.selected) ?? devices[0];
  const p = studio.profile(d);
  const ground = useWindowKeys(window);
  useBackdrop(window, SIDEBAR_WIDTH);

  const open = (next: Tab) => {
    if (next === 'audioCenter' && d.transport !== 'virtual') {
      const known = state.profiles.find((prof) => prof.kind === 'center');
      if (known) studio.patch({ selected: known.id });
      else studio.create('center', t('audioCenter'));
    }
    show(next);
  };

  const formatIO = (inputs: number, outputs: number): string => {
    const ins = inputs === 1 ? t('audioInOne') : t('audioInMany', { n: inputs });
    const outs = outputs === 1 ? t('audioOutOne') : t('audioOutMany', { n: outputs });
    return t('audioIOExact', { ins, outs });
  };

  const renderDeviceRow = (item: Device) => {
    const selected = item === d;
    const isDefaultOut =
      cast.output === item.id ||
      cast.audio.some((a) => a.id === item.id) ||
      (!cast.output &&
        !cast.audio.length &&
        sound.outputs.some((o) => o.selected && o.id === item.id));
    const isDefaultIn = item.id === state.input;
    const isAlerts = state.alerts ? item.id === state.alerts : isDefaultOut;
    const isMaster = item.id === p.master && d.transport === 'virtual';
    const ink = selected ? colorToken('accentForeground') : colorToken('textPrimary');
    const subInk = selected ? colorToken('accentForeground', 0.84) : colorToken('textSecondary');
    const roleInk = selected ? colorToken('accentForeground') : colorToken('textSecondary');

    return (
      <Pressable
        key={item.id}
        ariaLabel={local(item.name)}
        ariaPressed={selected}
        onActivate={() => {
          studio.patch({ selected: item.id });
          if (tab !== 'audioCenter' || item.transport !== 'virtual') show('audioDevices');
        }}
        style={{
          layout: {
            width: pct(100),
            padding: insets(7, 10),
          },
          corners: corners(9, 'superellipse', 1.4),
          material: new SolidMaterial(selected ? colorToken('accent') : transparentColor),
          states: selected
            ? undefined
            : { hover: { material: new SolidMaterial(colorToken('surfaceHover')) } },
        }}
      >
        <Row gapPx={10} align="center" style={{ layout: { width: pct(100) } }}>
          <DeviceBadge item={item} selected={selected} />
          <Stack gapPx={1} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
            <Text
              size={13.5}
              weight={selected ? 600 : 500}
              style={{ typography: { color: ink, truncate: true } }}
            >
              {local(item.name)}
            </Text>
            <Text size={11.5} style={{ typography: { color: subInk, truncate: true } }}>
              {formatIO(item.inputs, item.outputs)}
            </Text>
          </Stack>
          {(isDefaultIn || isAlerts || isDefaultOut || isMaster) && (
            <Row gapPx={5} align="center" style={{ layout: { flexShrink: 0 } }}>
              {isDefaultIn && <KgxIcon name="mic" size={14} color={roleInk} />}
              {isAlerts && <KgxIcon name="bell" size={14} color={roleInk} />}
              {isDefaultOut && <KgxIcon name="volume-2" size={14} color={roleInk} />}
              {isMaster && <KgxIcon name="clock" size={13} color={roleInk} />}
            </Row>
          )}
        </Row>
      </Pressable>
    );
  };

  const sidebarFooter = (
    <Stack
      gapPx={6}
      style={{
        layout: {
          width: pct(100),
          padding: insets(8, 10),
          flexShrink: 0,
        },
        border: {
          width: 0,
          style: 'solid',
          color: colorToken('borderSubtle'),
          sides: { top: { width: 1, color: colorToken('borderSubtle') } },
        },
      }}
    >
      {adding && (
        <Stack gapPx={3}>
          {kinds.map((kind) => (
            <Button
              key={kind}
              size="sm"
              onClick={() => {
                const n = state.profiles.filter((prof) => prof.kind === kind).length;
                studio.create(kind, t(names[kind]) + (n ? ' ' + (n + 1) : ''));
                show(kind === 'center' ? 'audioCenter' : 'audioDevices');
                add(false);
              }}
            >
              {t(names[kind])}
            </Button>
          ))}
        </Stack>
      )}
      <Row gapPx={6} align="center">
        <Button size="sm" aria-label={t('audioNew')} onClick={() => add(!adding)}>
          <KgxIcon name="plus" size={14} />
        </Button>
        <Button
          size="sm"
          aria-label={t('audioRemove')}
          disabled={d.transport !== 'virtual'}
          onClick={() => studio.remove(d.id)}
        >
          <KgxIcon name="minus" size={14} />
        </Button>
        <Box style={{ layout: { flexGrow: 1 } }} />
        <Button size="sm" aria-label={t('audioAct')} onClick={() => show('audioDevices')}>
          <KgxIcon name="settings" size={14} />
        </Button>
      </Row>
    </Stack>
  );

  return (
    <Box
      boxRef={ground}
      dataKind="audio-setup"
      tabIndex={0}
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && /^[1-4]$/.test(e.key)) {
          e.preventDefault();
          open(tabs[Number(e.key) - 1]);
        }
      }}
      style={{
        ...BARE,
        layout: { width: pct(100), height: pct(100), overflow: 'hidden' },
      }}
    >
      <SidebarLayout
        style={BARE}
        sidebar={{
          width: SIDEBAR_WIDTH,
          backdrop: window.backdrop !== undefined,
          ariaLabel: t('audioDevices'),
          header: window.controls ? <WindowControls {...window.controls} /> : <Box />,
          footer: sidebarFooter,
          children: (
            <Stack gapPx={3} style={{ layout: { width: pct(100) } }}>
              {devices.map(renderDeviceRow)}
            </Stack>
          ),
        }}
        toolbar={(trigger) => (
          <Row
            align="center"
            justify="between"
            gapPx={10}
            style={{
              layout: {
                height: px(WINDOW_HEADER_HEIGHT),
                padding: insets(0, 16, 0, trigger ? WINDOW_LIGHTS_INSET : 16),
                flexShrink: 0,
              },
            }}
          >
            <Row align="center" gapPx={8}>
              {trigger && window.controls && <WindowControls {...window.controls} />}
              {trigger}
            </Row>
            <SegmentedControl<Tab>
              size="sm"
              aria-label={t('Audio & MIDI Setup')}
              value={tab}
              items={tabs.map((value) => ({ value, label: t(value) }))}
              onChange={open}
            />
            <Box style={{ layout: { width: px(16) } }} />
          </Row>
        )}
      >
        <Box
          style={{
            layout: {
              flexGrow: 1,
              minHeight: px(0),
              overflow: 'auto',
              padding: insets(4, 18, 16, 18),
            },
          }}
        >
          <Form formStyle="grouped" style={{ layout: { width: pct(100), gap: px(12) } }}>
            {cast.source === 'demo' && (
              <Text tone="secondary" size={11}>
                {t('audioWarn')}
              </Text>
            )}
            {state.error && <Text role="alert">{t('audioMissing')}</Text>}
            {tab === 'audioDevices' && (
              <Inspector key={d.id} studio={studio} d={d} p={p} room={() => open('audioCenter')} />
            )}
            {tab === 'audioCenter' && <Room key={d.id} p={p} studio={studio} low={low} />}
            {tab === 'audioGraph' && <Patchbay studio={studio} />}
            {tab === 'midiStudio' && <MidiView studio={studio} midi={controller} />}
          </Form>
        </Box>
      </SidebarLayout>
    </Box>
  );
}
