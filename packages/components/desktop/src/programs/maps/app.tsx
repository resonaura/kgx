/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { insets, pct, px } from '@kgx/ir';
import { MapView, type MapStage } from '@kgx/maps';
import { Box, Text, useKgxUi } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { useSystemTimeLocale } from '../../locale/system.js';
import { QuestionPanel } from '../../privacy/panel.js';
import { BARE } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { HEADER } from '../tools.js';
import { MapFoot, MapKnobs } from './controls.js';
import { mapLanguage } from './format.js';
import { drawMapsPicture, overlayOf } from './pins.js';
import type { MapsSession } from './session.js';
import { MAPS_SIDEBAR, MapsSidebar } from './sidebar.js';

const REST_MS = 220;
const STEP = 90;

export function MapsApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: MapsSession;
}): React.ReactElement {
  const t = useTranslation();
  const locale = useSystemTimeLocale();
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const ground = useWindowKeys(window);
  const state = React.useSyncExternalStore(session.subscribe, session.state, session.state);
  const [stage, setStage] = React.useState<MapStage>();
  const [searching, setSearching] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  const [start] = React.useState(() => session.camera);
  const language = mapLanguage(locale.preferredLanguages[0]);
  const { saved, place, directions, here } = state;
  const overlay = React.useMemo(
    () => overlayOf({ saved, place, directions, here }),
    [saved, place, directions, here],
  );

  const { move } = state;
  React.useEffect(() => {
    if (!stage || !move) return;
    if ('fit' in move) stage.fit(move.fit);
    else stage.fly(move.to);
  }, [stage, move]);

  React.useEffect(() => {
    if (!stage) return;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const stop = stage.subscribe(() => {
      clearTimeout(rest);
      rest = setTimeout(() => session.looked(stage.camera()), REST_MS);
    });
    return () => {
      clearTimeout(rest);
      stop();
    };
  }, [stage, session]);

  const keys = (key: string, command: boolean, shift: boolean): boolean => {
    if (command) {
      const act: Readonly<Record<string, () => void>> = {
        f: () => setSearching((n) => n + 1),
        l: () => void session.locate(),
        d: () => session.setDepth(state.depth === '3d' ? '2d' : '3d'),
        r: () => session.startDirections(),
        s: () => place && session.toggleSaved(place),
        '1': () => session.setGround('standard'),
        '2': () => session.setGround('satellite'),
        '=': () => stage?.zoomBy(1, undefined, 280),
        '+': () => stage?.zoomBy(1, undefined, 280),
        '-': () => stage?.zoomBy(-1, undefined, 280),
        arrowup: () => stage?.straighten(),
      };
      const chosen = act[key.toLowerCase()];
      chosen?.();
      return chosen !== undefined;
    }
    if (key === 'Escape') {
      if (state.query !== '') session.type('');
      else if (directions) session.closeDirections();
      else session.closePlace();
      return true;
    }
    const [x, y] = { ArrowLeft: [1, 0], ArrowRight: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[
      key
    ] ?? [0, 0];
    if (!stage || (x === 0 && y === 0)) return false;
    // With Shift the arrows turn the map and lean it.
    if (shift) stage.turn(x * 10, y * 8);
    else stage.slide({ x: x * STEP, y: y * STEP });
    return true;
  };

  return (
    <Box
      boxRef={ground}
      dataKind="maps-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (
          keys(event.key, event.metaKey === true || event.ctrlKey === true, event.shiftKey === true)
        )
          event.preventDefault();
      }}
      style={{
        ...BARE,
        layout: {
          position: 'relative',
          width: pct(100),
          height: pct(100),
          overflow: 'hidden',
          padding: insets(0),
        },
      }}
    >
      <MapView
        ariaLabel={t('Maps')}
        look={{ ground: state.ground, depth: state.depth, dark, language, places: true }}
        start={start}
        overlay={overlay}
        insets={{ top: HEADER, right: 60, bottom: 30, left: MAPS_SIDEBAR }}
        drawPicture={drawMapsPicture}
        onStage={setStage}
        onFail={() => setFailed(true)}
        onClick={(hit) => {
          if (hit?.on === 'pin') {
            const one = saved.find(({ id }) => id === hit.id);
            if (one) session.choose(one);
          } else session.pick(hit);
        }}
        onMenu={(point) => stage && session.drop(stage.unproject(point), t('mapDropped'))}
      />
      <MapFoot stage={stage} state={state} left={MAPS_SIDEBAR} />
      <MapsSidebar window={window} session={session} state={state} searching={searching} />
      <MapKnobs session={session} state={state} stage={stage} />
      {failed && !stage && (
        <Box
          style={{
            layout: { position: 'absolute', inset: { top: px(200), left: px(MAPS_SIDEBAR + 40) } },
          }}
        >
          <QuestionPanel style={{ layout: { padding: insets(16, 20) } }}>
            <Text size={13}>{t('mapNoGraphics')}</Text>
          </QuestionPanel>
        </Box>
      )}
    </Box>
  );
}
