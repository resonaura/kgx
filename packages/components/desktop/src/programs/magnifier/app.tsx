/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { colorToken, insets, pct, px } from '@kgx/ir';
import {
  Box,
  Button,
  KgxIcon,
  Row,
  SidebarLayout,
  Text,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import { SIGNS } from './icons.js';
import { sourceName } from './names.js';
import type { MagnifierSession } from './session.js';
import { Controls } from './view/controls.js';
import { Drawer } from './view/drawer.js';
import { useDuo, useKept, useOptics, useReader, useView } from './view/hooks.js';
import { ReaderPage } from './view/reader.js';
import { MagnifierSidebar } from './view/sidebar.js';
import { Stage } from './view/stage.js';

const SIDEBAR = 220;
const DRAWER = 236;
/** What the picture and the glass over it need. */
const BODY = 380;

function press(session: MagnifierSession, event: HostKeyEvent): boolean {
  const key = event.key.toLowerCase();
  const { zoom } = session.view.state().aim;
  const reads = session.reader.state.state().phase !== 'shut';
  if (event.metaKey || event.ctrlKey) {
    if (key === 'r' && event.shiftKey) session.read();
    else if (key === 'c' && event.shiftKey && reads) session.host.copy(session.reader.text);
    else if (event.altKey && (key === 'f' || key === 'ƒ'))
      session.prefer({ drawer: !session.look.state().drawer });
    else if (key === 's' && event.metaKey && event.ctrlKey)
      session.prefer({ sidebar: !session.look.state().sidebar });
    else if (event.altKey || event.shiftKey) return false;
    else if (key === 's') session.take();
    else if (key === 'r') session.turn(1);
    else if (key === 'l') session.turn(-1);
    else if (key === '=' || key === '+') session.zoom(zoom * 1.25);
    else if (key === '-') session.zoom(zoom * 0.8);
    else if (key === '0') session.zoom(1);
    else return false;
    return true;
  }
  if (reads) {
    if (event.key !== 'Escape') return false;
    session.reader.close();
    return true;
  }
  const by = event.shiftKey ? 120 : 30;
  switch (event.key) {
    case ' ':
      session.hold();
      return true;
    case 'Escape':
      if (session.live) return false;
      session.hold();
      return true;
    case 'ArrowLeft':
      session.move(by, 0);
      return true;
    case 'ArrowRight':
      session.move(-by, 0);
      return true;
    case 'ArrowUp':
      session.move(0, by);
      return true;
    case 'ArrowDown':
      session.move(0, -by);
      return true;
    default:
      return false;
  }
}

/** Why there is no picture, and what the person can do about it. */
function Nothing({ session }: { readonly session: MagnifierSession }): React.ReactElement | null {
  const t = useTranslation();
  const { phase, trouble, sources } = useOptics(session);
  if (phase === 'live' && trouble === undefined) return null;
  const words =
    trouble !== undefined
      ? phraseWords(trouble, t)
      : t(
          sources.length === 0
            ? 'No camera is connected.'
            : phase === 'opening'
              ? 'Opening the camera…'
              : 'Magnifier needs your permission to show this picture.',
        );
  return (
    <Box
      style={{
        layout: {
          ...column.layout,
          position: 'absolute',
          inset: { left: px(0), right: px(0), top: px(0), bottom: px(60) },
          alignItems: 'center',
          justifyContent: 'center',
          gap: px(14),
          padding: insets(24),
        },
      }}
    >
      <KgxIcon icon={SIGNS.camera} size={40} color={colorToken('textMuted')} />
      <Text
        size={13.5}
        tone="secondary"
        style={{ typography: { align: 'center' } }}
        {...(trouble === undefined ? {} : { role: 'alert' as const })}
      >
        {words}
      </Text>
      {(phase === 'ask' || (phase === 'shut' && sources.length > 0)) && (
        <Button variant="primary" onPress={session.again}>
          {t('Show Picture')}
        </Button>
      )}
    </Box>
  );
}

/** Looks at things through a camera, or at a part of the screen, and shows them large. */
export function MagnifierApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: MagnifierSession;
}): React.ReactElement {
  const t = useTranslation();
  const kept = useKept(session);
  const { beside, trouble, shot, held } = useView(session);
  const { open, sources } = useOptics(session);
  const { phase } = useReader(session);
  session.duo = useDuo(session);
  React.useEffect(() => session.show(), [session]);

  const active = window.controls?.active !== false;
  React.useEffect(() => {
    if (active) session.refresh();
  }, [session, active]);

  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow]);
  const sidebar = narrow ? aside : kept.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const ground = useWindowKeys(window, phase);

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.prefer({ sidebar: !sidebar }))}
    />
  );
  const body = window.width - (sidebar ? SIDEBAR : 0);
  const reads = phase !== 'shut';
  const drawer = kept.drawer && !reads && body - DRAWER >= 200 ? DRAWER : 0;
  const width = Math.max(1, body - drawer);
  const height = Math.max(1, window.height - HEADER);
  const pair = beside !== null && !reads;
  const half = Math.floor((width - 2) / 2);
  const source = sources.find(({ id }) => id === open);
  const title =
    shot !== null
      ? t('Snapshot')
      : held !== null
        ? t('Freeze Frame')
        : source
          ? sourceName(source, t)
          : t('Magnifier');

  return (
    <Box
      boxRef={ground}
      dataKind="magnifier-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (!press(session, event)) return;
        event.preventDefault();
        event.stopPropagation();
      }}
      style={{
        layout: { position: 'relative', width: pct(100), height: pct(100), overflow: 'hidden' },
      }}
    >
      <SidebarLayout
        collapses={false}
        style={BARE}
        height={window.height}
        {...(sidebar
          ? {
              sidebar: {
                width: SIDEBAR,
                ariaLabel: t('Cameras and Snapshots'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <MagnifierSidebar session={session} />,
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: { ...column.layout, position: 'relative', flexGrow: 1, width: pct(100) },
          }}
        >
          <Box
            style={{
              layout: {
                display: 'flex',
                direction: 'row',
                alignItems: 'center',
                gap: px(8),
                width: pct(100),
                height: px(HEADER),
                flexShrink: 0,
                padding: insets(0, 14, 0, sidebar ? 18 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Text
              size={14}
              weight={700}
              style={{
                layout: { flexGrow: 1, width: px(0), minWidth: px(0) },
                typography: { truncate: true },
              }}
            >
              {title}
            </Text>
            <Tools>
              <Tool
                label={t(reads ? 'Hide Reader' : 'Show Reader')}
                icon={SIGNS.reader}
                on={reads}
                keys="Meta+Shift+R"
                action={reads || session.size() ? session.read : undefined}
              />
              <Tool
                label={t(kept.drawer ? 'Hide Filters' : 'Show Filters')}
                icon={SIGNS.filters}
                on={drawer > 0}
                keys="Meta+Alt+F"
                action={reads ? undefined : () => session.prefer({ drawer: !kept.drawer })}
              />
            </Tools>
          </Box>
          <Box
            style={{
              layout: { display: 'flex', direction: 'row', width: pct(100), height: px(height) },
            }}
          >
            <Box
              style={{
                layout: {
                  position: 'relative',
                  display: 'flex',
                  direction: 'row',
                  justifyContent: 'between',
                  width: px(width),
                  height: px(height),
                  flexShrink: 0,
                  overflow: 'hidden',
                },
              }}
            >
              {!reads && (
                <Stage session={session} side="main" width={pair ? half : width} height={height} />
              )}
              {pair && <Stage session={session} side="beside" width={half} height={height} />}
              {!reads && session.live && <Nothing session={session} />}
              {!reads && <Controls session={session} width={width} />}
              {trouble !== null && (
                <Box
                  role="alert"
                  style={{
                    layout: {
                      position: 'absolute',
                      inset: { left: px(16), right: px(16), top: px(12) },
                    },
                  }}
                >
                  <Text size={12.5} tone="critical" style={{ typography: { align: 'center' } }}>
                    {phraseWords(trouble, t)}
                  </Text>
                </Box>
              )}
              {reads && <ReaderPage session={session} width={width} />}
            </Box>
            {drawer > 0 && <Drawer session={session} width={drawer} />}
          </Box>
        </Box>
      </SidebarLayout>
    </Box>
  );
}
