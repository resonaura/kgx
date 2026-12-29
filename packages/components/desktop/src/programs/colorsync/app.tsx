/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import { Box, SegmentedControl, Select, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER } from '../tools.js';
import { TAB_NAMES } from './names.js';
import { TABS, type ColorSession, type Tab } from './session.js';
import { Aid } from './view/aid.js';
import { Calculator } from './view/calculator.js';
import { Devices } from './view/devices.js';
import { Filters } from './view/filters.js';
import { useLook } from './view/parts.js';
import { inOrder, Profiles } from './view/profiles.js';

/** With less room the tabs are a list. */
const TABBED = 640;

function press(session: ColorSession, event: HostKeyEvent): boolean {
  const { tab } = session.view.state();
  const key = event.key.toLowerCase();
  if (!event.metaKey && !event.ctrlKey) {
    if (tab !== 'profiles') return false;
    if (event.key === 'ArrowDown') session.step(1, inOrder(session));
    else if (event.key === 'ArrowUp') session.step(-1, inOrder(session));
    else return false;
    return true;
  }
  const next = TABS[Number(key) - 1];
  const { shown } = session;
  if (next) session.set({ tab: next });
  else if (key === 'o' && session.host.choose) session.attempt(() => session.add());
  else if (key === 's' && session.host.save && tab === 'profiles' && shown)
    session.attempt(() => session.export(shown));
  else return false;
  return true;
}

/** The colour profiles of the computer: what is in them, whether they are whole, and who has which. */
export function ColorApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: ColorSession;
}): React.ReactElement {
  const t = useTranslation();
  const { tab } = useLook(session);
  const ground = useWindowKeys(window, tab);
  const { width } = window;
  const height = window.height - HEADER;
  const items = TABS.map((value) => ({ value, label: t(TAB_NAMES[value]) }));
  const choose = (next: Tab): void => session.set({ tab: next, trouble: null });
  React.useEffect(() => {
    session.filters.refresh();
    session.attempt(() => session.port.refresh());
  }, [session]);
  return (
    <Box
      boxRef={ground}
      dataKind="colorsync-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!press(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        layout: { ...column.layout, width: pct(100), height: pct(100), overflow: 'hidden' },
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            width: pct(100),
            height: px(HEADER),
            flexShrink: 0,
            padding: insets(0, 14, 0, WINDOW_LIGHTS_INSET),
          },
        }}
      >
        {window.controls && (
          <Box style={{ layout: { position: 'absolute', inset: { left: px(14), top: px(19) } } }}>
            <WindowControls {...window.controls} />
          </Box>
        )}
        {width >= TABBED ? (
          <SegmentedControl<Tab>
            aria-label={t('ColorSync Utility')}
            purpose="tabs"
            value={tab}
            items={items}
            onChange={choose}
          />
        ) : (
          <Select<Tab>
            aria-label={t('ColorSync Utility')}
            value={tab}
            items={items}
            onChange={choose}
          />
        )}
      </Box>
      <Box style={{ layout: { width: pct(100), height: px(height) } }}>
        {tab === 'aid' && <Aid session={session} />}
        {tab === 'profiles' && <Profiles session={session} width={width} height={height} />}
        {tab === 'devices' && <Devices session={session} width={width} />}
        {tab === 'filters' && <Filters session={session} width={width} />}
        {tab === 'calculator' && <Calculator session={session} width={width} />}
      </Box>
    </Box>
  );
}
