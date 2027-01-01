/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import {
  Box,
  Button,
  Select,
  Slider,
  Text,
  useKgxUi,
  useUiLanguage,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column } from '../tools.js';
import { APERTURES, LABELS, METER_SPACES, written, type MeterSpace } from './color.js';
import { Lens } from './lens.js';
import { SPACE_NAMES } from './names.js';
import type { MeterSession } from './session.js';

const HEAD = 46;
const row = { display: 'flex', direction: 'row', alignItems: 'center' } as const;

function press(session: MeterSession, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  if (event.metaKey || event.ctrlKey) {
    // With Option a letter may come as the sign that it writes.
    if (key === 'c' && event.shiftKey) session.copyText();
    else if (event.altKey && (key === 'c' || key === 'ç'))
      session.attempt(() => session.copyPicture());
    else if (key === 'l') session.lock('both');
    else if (key === 'x') session.lock('x');
    else if (key === 'y') session.lock('y');
    else return false;
    return true;
  }
  const by = event.shiftKey ? 10 : 1;
  switch (event.key) {
    case 'ArrowLeft':
      return session.nudge(-by, 0);
    case 'ArrowRight':
      return session.nudge(by, 0);
    case 'ArrowUp':
      return session.nudge(0, -by);
    case 'ArrowDown':
      return session.nudge(0, by);
    default:
      return false;
  }
}

function Numbers({ session }: { readonly session: MeterSession }): React.ReactElement {
  const { locale = 'en-US' } = useUiLanguage();
  const { space, form } = session.view.state();
  const { parts } = session;
  return (
    <Box style={{ layout: { ...column.layout, gap: px(4), width: pct(100) } }}>
      {LABELS(space).map((name, at) => {
        const part = parts?.[at];
        const value = part === undefined ? '–' : written(part, space, form, locale);
        return (
          <Box
            key={name}
            role="group"
            ariaLabel={`${name} ${value}`}
            style={{ layout: { ...row, gap: px(12), width: pct(100) } }}
          >
            <Box style={{ layout: { width: px(22), flexShrink: 0 } }}>
              <Text size={15} tone="muted">
                {name}
              </Text>
            </Box>
            <Text size={24} weight={600} style={{ typography: { tabularNums: true } }}>
              {value}
              {space !== 'lab' && form === 'percent' && part !== undefined ? ' %' : ''}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}

/** Why there are no pixels, and what the person can do about it. */
function Shut({ session }: { readonly session: MeterSession }): React.ReactElement {
  const t = useTranslation();
  const { screen } = session;
  const { access, trouble } = screen.state();
  return (
    <Box style={{ layout: { ...column.layout, gap: px(10), width: pct(100) } }}>
      <Text size={12.5} tone={trouble === undefined ? 'secondary' : 'critical'}>
        {trouble !== undefined
          ? phraseWords(trouble, t)
          : t(
              access === 'ask'
                ? 'The browser has to share this tab before its pixels can be read.'
                : 'The pixels of the screen cannot be read here.',
            )}
      </Text>
      {access === 'ask' && screen.allow && (
        <Button
          size="sm"
          variant="primary"
          onPress={() => session.attempt(async () => screen.allow?.())}
        >
          {t('Share the Screen…')}
        </Button>
      )}
      {screen.pick && (
        <Button size="sm" onPress={() => session.attempt(() => session.pick())}>
          {t('Pick a Color from the Screen')}
        </Button>
      )}
    </Box>
  );
}

/** Tells the colour below the pointer, in any window. */
export function MeterApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: MeterSession;
}): React.ReactElement {
  const t = useTranslation();
  const { viewport } = useKgxUi();
  const { width, height, backdrop, controls } = window;
  const look = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );
  const reading = React.useSyncExternalStore(
    session.reading.subscribe,
    session.reading.state,
    session.reading.state,
  );
  const { access, scale, space } = React.useSyncExternalStore(
    session.screen.subscribe,
    session.screen.state,
    session.screen.state,
  );
  const ground = useWindowKeys(window, '');
  const clear = look.clear && backdrop !== undefined && !viewport.reducedTransparency;
  React.useEffect(() => session.start(), [session]);
  React.useLayoutEffect(
    () => backdrop?.(clear ? [{ x: 0, y: 0, width, height }] : [], 'glass'),
    [backdrop, clear, width, height],
  );
  const shut = access !== 'open' && !reading;
  const at = Math.max(
    0,
    APERTURES.findIndex((one) => one === look.aperture),
  );
  const place = reading && {
    x: Math.floor(reading.at.x / scale),
    y: Math.floor(reading.at.y / scale),
  };
  const locked = [look.lockX !== null && 'X', look.lockY !== null && 'Y'].filter(Boolean);
  return (
    <Box
      boxRef={ground}
      dataKind="meter-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!press(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        layout: { ...column.layout, width: pct(100), height: pct(100), overflow: 'hidden' },
        material: new SolidMaterial(colorToken('surface', clear ? 0.55 : 1)),
      }}
    >
      <Box
        style={{
          layout: {
            ...row,
            position: 'relative',
            justifyContent: 'end',
            width: pct(100),
            height: px(HEAD),
            flexShrink: 0,
            padding: insets(0, 14, 0, WINDOW_LIGHTS_INSET),
          },
        }}
      >
        {controls && (
          <Box style={{ layout: { position: 'absolute', inset: { left: px(14), top: px(16) } } }}>
            <WindowControls {...controls} />
          </Box>
        )}
        <Select<MeterSpace>
          size="sm"
          aria-label={t('Color Space')}
          value={look.space}
          items={METER_SPACES.map((value) => ({ value, label: t(SPACE_NAMES[value]) }))}
          onChange={(space) => session.set({ space })}
        />
      </Box>
      <Box style={{ layout: { ...row, alignItems: 'start', gap: px(18), padding: insets(2, 16) } }}>
        <Lens
          reading={reading}
          zoom={look.zoom}
          aperture={look.aperture}
          space={space}
          label={t('The pixels below the pointer')}
        />
        <Box style={{ layout: { ...column.layout, flexGrow: 1, width: px(0), gap: px(10) } }}>
          {shut ? (
            <Shut session={session} />
          ) : (
            <>
              <Numbers session={session} />
              {(look.location || locked.length > 0) && place && (
                <Text size={12} tone="muted" style={{ typography: { tabularNums: true } }}>
                  {[
                    `(${place.x}, ${place.y})`,
                    ...(locked.length > 0
                      ? [t('Locked: {axes}', { axes: locked.join(', ') })]
                      : []),
                  ].join(' · ')}
                </Text>
              )}
            </>
          )}
          {look.trouble !== null && (
            <Text size={12} tone="critical">
              {phraseWords(look.trouble, t)}
            </Text>
          )}
        </Box>
      </Box>
      <Box style={{ layout: { width: pct(100), padding: insets(10, 16, 12, 16) } }}>
        <Slider
          label={t('Aperture Size')}
          valueLabel={`${look.aperture} × ${look.aperture}`}
          min={0}
          max={APERTURES.length - 1}
          step={1}
          value={at}
          onChange={(next) => session.set({ aperture: APERTURES[next] ?? 1 })}
        />
      </Box>
    </Box>
  );
}
