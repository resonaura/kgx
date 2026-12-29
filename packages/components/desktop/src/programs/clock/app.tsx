/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useSystemTimeLocale } from '../../locale/system.js';
import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import {
  Box,
  Button,
  KgxIcon,
  Row,
  SegmentedControl,
  Stack,
  Text,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { BARE } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { AlarmEditorModal, AlarmsTab } from './alarms.js';
import type { ClockSession } from './session.js';
import { StopwatchTab } from './stopwatch.js';
import { TimersTab } from './timers.js';
import type { ClockTab, RingingAlert } from './types.js';
import { AddCityModal, WorldClockTab } from './world-clock.js';
import { useTranslation, useLocalize, localizeItems } from '../../locale/i18n.js';

const TABS: readonly { readonly value: ClockTab; readonly label: string }[] = [
  { value: 'world', label: 'World Clock' },
  { value: 'alarms', label: 'Alarms' },
  { value: 'stopwatch', label: 'Stopwatch' },
  { value: 'timers', label: 'Timers' },
];

function handleClockKey(session: ClockSession, event: HostKeyEvent): boolean {
  const { tab, modal } = session.view.state();
  if (event.key === 'Escape' && modal !== null) {
    session.setModal(null);
    return true;
  }
  if (modal !== null) return false;

  if ((event.metaKey || event.ctrlKey) && !event.altKey) {
    const key = event.key.toLowerCase();
    const nextTab = ({ '1': 'world', '2': 'alarms', '3': 'stopwatch', '4': 'timers' } as const)[
      key
    ];
    if (nextTab) {
      session.setTab(nextTab);
      return true;
    }
    if (key === 'n' && tab !== 'stopwatch') {
      session.triggerPrimaryAdd();
      return true;
    }
    if (key === 'l' && tab === 'stopwatch') {
      session.recordLap();
      return true;
    }
    return false;
  }

  if (
    event.key === ' ' &&
    tab === 'stopwatch' &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.altKey
  ) {
    session.toggleStopwatch();
    return true;
  }
  return false;
}

function RingingBanner({
  alert,
  session,
}: {
  readonly alert: RingingAlert;
  readonly session: ClockSession;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  return (
    <Row
      dataKind="clock-ringing-banner"
      align="center"
      justify="between"
      gapPx={12}
      style={{
        layout: {
          margin: insets(6, 20, 2, 20),
          padding: insets(10, 14),
          flexShrink: 0,
        },
        corners: corners(14, 'superellipse', 1.4),
        border: { width: 1, style: 'solid', color: colorToken('accent') },
        material: new SolidMaterial(colorToken('accent', 0.14)),
      }}
    >
      <Row align="center" gapPx={10} style={{ layout: { minWidth: px(0), flexGrow: 1 } }}>
        <KgxIcon name="bell" size={18} color={colorToken('accent')} />
        <Stack gapPx={1} style={{ layout: { minWidth: px(0) } }}>
          <Text size={13.5} weight={600} style={{ typography: { truncate: true } }}>
            {localize(alert.title)}
          </Text>
          <Text size={12} tone="secondary" style={{ typography: { truncate: true } }}>
            {alert.body}
          </Text>
        </Stack>
      </Row>
      <Row gapPx={8} align="center">
        {alert.kind === 'alarm' && alert.snoozeAllowed && (
          <Button size="sm" variant="secondary" onClick={() => session.snoozeAlert(alert.id)}>
            {t('Snooze')}
          </Button>
        )}
        {alert.kind === 'timer' && (
          <Button size="sm" variant="secondary" onClick={() => session.repeatTimerAlert(alert.id)}>
            {t('Repeat')}
          </Button>
        )}
        <Button size="sm" variant="primary" onClick={() => session.stopAlert(alert.id)}>
          {t('Stop')}
        </Button>
      </Row>
    </Row>
  );
}

/** Native macOS-style Clock app: World Clock, Alarms, Stopwatch, and concurrent Timers. */
export function ClockApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: ClockSession;
}): React.ReactElement {
  const localize = useLocalize();
  const t = useTranslation();
  const system = useSystemTimeLocale();
  React.useLayoutEffect(() => session.syncTimeLocale(system), [system, session]);
  const ground = useWindowKeys(window);
  const view = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );
  const state = React.useSyncExternalStore(
    session.state.subscribe,
    session.state.state,
    session.state.state,
  );

  const width = window.width > 0 ? window.width : 860;
  const height = window.height > 0 ? window.height : 620;
  const showAdd = view.tab !== 'stopwatch';
  const addLabel =
    view.tab === 'world' ? t('Add City') : view.tab === 'alarms' ? t('Add Alarm') : t('New Timer');

  return (
    <Box
      boxRef={ground}
      tabIndex={0}
      dataKind="clock-app"
      onKeyDown={(event) => {
        if (handleClockKey(session, event)) event.preventDefault();
      }}
      style={{
        ...BARE,
        layout: {
          ...column.layout,
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
        },
      }}
    >
      {/* Unified macOS titlebar/toolbar with centered 4-tab SegmentedControl & context '+' */}
      <Row
        dataKind="clock-toolbar"
        align="center"
        justify="between"
        gapPx={12}
        style={{
          layout: {
            width: pct(100),
            height: px(HEADER),
            flexShrink: 0,
            padding: insets(0, 14, 0, window.controls ? WINDOW_LIGHTS_INSET : 14),
          },
        }}
      >
        <Box
          style={{
            layout: {
              width: px(96),
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              flexShrink: 0,
            },
          }}
        >
          {window.controls && <WindowControls {...window.controls} />}
        </Box>

        <SegmentedControl<ClockTab>
          aria-label={t('Clock sections')}
          size="sm"
          value={view.tab}
          items={localizeItems(TABS, localize)}
          onChange={(next) => session.setTab(next)}
        />

        <Row align="center" justify="end" style={{ layout: { width: px(96), flexShrink: 0 } }}>
          {showAdd && (
            <Tools>
              <Tool
                label={localize(addLabel)}
                icon="plus"
                keys="Meta+N"
                action={() => session.triggerPrimaryAdd()}
              />
            </Tools>
          )}
        </Row>
      </Row>
      <Box
        style={{
          layout: { width: pct(100), height: px(1), flexShrink: 0 },
          material: new SolidMaterial(colorToken('separator')),
        }}
      />

      {/* Active ringing alert banners (in-app Snooze / Repeat / Stop) */}
      {state.ringing.map((alert) => (
        <RingingBanner key={alert.id} alert={alert} session={session} />
      ))}

      {/* Active Tab Content */}
      <Box
        style={{
          layout: {
            ...column.layout,
            flexGrow: 1,
            width: pct(100),
            minHeight: px(0),
            overflow: 'hidden',
          },
        }}
      >
        {view.tab === 'world' && <WorldClockTab session={session} windowWidth={width} />}
        {view.tab === 'alarms' && <AlarmsTab session={session} windowWidth={width} />}
        {view.tab === 'stopwatch' && <StopwatchTab session={session} />}
        {view.tab === 'timers' && (
          <TimersTab session={session} windowWidth={width} windowHeight={height} />
        )}
      </Box>

      {/* Modals */}
      {view.modal?.kind === 'add-city' && <AddCityModal session={session} windowHeight={height} />}
      {view.modal?.kind === 'edit-alarm' && (
        <AlarmEditorModal session={session} alarmId={view.modal.alarmId} windowHeight={height} />
      )}
    </Box>
  );
}
