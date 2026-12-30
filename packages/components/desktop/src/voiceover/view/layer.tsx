/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { AccessBox } from '@kgx/host';
import { colorToken, insets, SolidMaterial } from '@kgx/ir';
import { frontApp, type Screen } from '@kgx/spaces';
import { FRAME } from '@kgx/shell';
import { Box, useKgxUi } from '@kgx/ui';
import type { DesktopShell } from '../../core/shell.js';
import { useTranslation } from '../../locale/i18n.js';
import { systemLocale, useSystemTimeLocale } from '../../locale/system.js';
import { languageOfText } from '../../programs/magnifier/reader.js';
import { useShell } from '../../view/context.js';
import { VoiceOver } from '../engine.js';
import type { VoiceOverPort } from '../port.js';
import { joined, type FrontPlace } from '../read/join.js';
import { itemWords, type Words } from '../speak/words.js';
import { CaptionPanel, ListPanel } from './panels.js';
import { CursorRing, Magnified } from './ring.js';
import { TouchLayer } from './touch.js';

const NOWHERE: AccessBox = { x: 0, y: 0, width: 1, height: 1 };

/** The screen that most of a thing is on, or the first one. */
export function screenOf(box: AccessBox, screens: readonly AccessBox[]): AccessBox {
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  return (
    screens.find(
      (one) => x >= one.x && x < one.x + one.width && y >= one.y && y < one.y + one.height,
    ) ??
    screens[0] ??
    NOWHERE
  );
}

/** Where the program in front draws, when its window is one of the compositor. */
function frontOf(shell: DesktopShell): FrontPlace | null {
  const { focused, windows } = shell.state().desktop;
  if (focused === null) return null;
  const client = shell.ports.windows.state().windows.find(({ id }) => id === focused);
  const rect = windows[focused]?.rect;
  if (!client || !rect || client.minimized) return null;
  return { window: focused, x: rect.x, y: rect.y + (client.wantsFrame ? FRAME.title : 0) };
}

/** The screen reader over everything else, while it is on. */
export function VoiceOverLayer({
  screens,
}: {
  readonly screens: readonly Screen[];
}): React.ReactElement | null {
  const port = useShell().ports.voiceover;
  return port ? <Listening port={port} screens={screens.map(({ frame }) => frame)} /> : null;
}

function Listening({
  port,
  screens,
}: {
  readonly port: VoiceOverPort;
  readonly screens: readonly AccessBox[];
}): React.ReactElement | null {
  const shell = useShell();
  const t = useTranslation();
  const { contentHost } = useKgxUi();
  // A host is the same for as long as the page is there, and so is what it hands out.
  const own = contentHost.useAccess?.() ?? null;
  const { programs } = port;
  const [tree] = React.useState(() =>
    own && programs ? joined(own, programs, () => frontOf(shell)) : own,
  );
  const locale = useSystemTimeLocale();
  const now = React.useRef<{ t: Words; language: string; screens: readonly AccessBox[] }>(null);
  now.current = { t, language: systemLocale(locale), screens };
  const [reader] = React.useState(
    () =>
      new VoiceOver(port.store, {
        tree: () => tree,
        ...(port.speech ? { speech: port.speech } : {}),
        ...(port.cues ? { cues: port.cues } : {}),
        words: () => now.current?.t ?? t,
        language: (text) => languageOfText(text, now.current?.language ?? 'en'),
        front: () => {
          const { desktop } = shell.state();
          return { window: desktop.focused, app: frontApp(desktop) ?? null };
        },
        screen: (box) => screenOf(box, now.current?.screens ?? []),
        open: (app) => shell.open(app),
        now: () => new Date(),
        report: (error) => console.error(`VoiceOver: ${String(error)}`),
      }),
  );
  const { store } = reader;
  const kept = React.useSyncExternalStore(store.subscribe, store.state, store.state);
  const state = React.useSyncExternalStore(
    reader.state.subscribe,
    reader.state.state,
    reader.state.state,
  );
  const { on } = kept;
  React.useEffect(() => {
    if (!on) return undefined;
    const stop = programs?.start();
    reader.start();
    const quiet = store.onAnnounce(reader.announce);
    return () => {
      quiet();
      stop?.();
      // It says goodbye when it is turned off, not when the whole shell goes.
      reader.stop(!store.state().on);
    };
  }, [reader, store, programs, on]);

  const { item, lists, writing } = state;
  const settings = reader.settings;
  const { quick, commander, keys } = settings;
  React.useEffect(() => {
    if (!on) return undefined;
    const known = reader.keys;
    return shell.shortcuts.over([...known.keys()], (stroke) => {
      const does = known.get(stroke);
      if (does === undefined) return false;
      reader.hear(does);
      return true;
    });
  }, [shell, reader, on, quick, commander, keys, writing, lists !== null]);

  if (!on) return null;
  const screen = screenOf(item?.box ?? NOWHERE, screens);
  const { mouse, trackpad, curtain, cursor, magnify } = settings;
  return (
    <Box
      ariaHidden
      dataKind="voiceover"
      style={{
        layout: { position: 'absolute', inset: insets(0), zIndex: 9500 },
        pointerEvents: 'none',
      }}
    >
      {curtain && (
        <Box
          dataKind="voiceover-curtain"
          style={{
            layout: { position: 'absolute', inset: insets(0) },
            material: new SolidMaterial(colorToken('shadow', 1)),
          }}
        />
      )}
      {!curtain && cursor && item?.box && <CursorRing box={item.box} />}
      {!curtain && magnify > 1 && item && (
        <Magnified
          item={item}
          words={itemWords(item, t, 'low').join(', ')}
          times={magnify}
          screen={screen}
        />
      )}
      {(trackpad || mouse === 'leads') && <Pointing reader={reader} blocks={trackpad} />}
      {!curtain && <CaptionPanel reader={reader} settings={settings} screen={screen} />}
      {!curtain && lists && <ListPanel reader={reader} open={lists} screen={screen} />}
    </Box>
  );
}

/** The pointer leads the cursor, or the whole screen is a trackpad for it. */
function Pointing({
  reader,
  blocks,
}: {
  readonly reader: VoiceOver;
  readonly blocks: boolean;
}): React.ReactElement | null {
  const { contentHost } = useKgxUi();
  const tree = contentHost.useAccess?.();
  React.useEffect(
    () => (blocks ? undefined : tree?.pointer?.((x, y) => reader.point(x, y))),
    [reader, tree, blocks],
  );
  return blocks ? <TouchLayer reader={reader} /> : null;
}
