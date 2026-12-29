/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import { Box, Row, SidebarLayout, WindowControls, WINDOW_LIGHTS_INSET } from '@kgx/ui';
import { useTranslation } from '../../locale/i18n.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, MenuTool, Tool, Tools } from '../tools.js';
import { mayDo, viewMenu } from './menus.js';
import type { DiskDialog, DiskSession } from './session.js';
import { SIGNS } from './signs.js';
import { DiskBody } from './view/body.js';
import { DiskDialogs } from './view/dialogs.js';
import { useLook, useStorage } from './view/parts.js';
import { DiskSidebar } from './view/sidebar.js';

const SIDEBAR = 220;
const BODY = 420;

function windowKeys(session: DiskSession, event: HostKeyEvent): boolean {
  if (!event.metaKey && !event.ctrlKey) return false;
  const { dialogs } = session.host;
  if (event.altKey) {
    if (event.key.toLowerCase() !== 's') return false;
    session.set({ sidebar: !session.view.state().sidebar });
    return true;
  }
  switch (event.key.toLowerCase()) {
    case '1':
      session.set({ devices: false });
      return true;
    case '2':
      session.set({ devices: true });
      return true;
    case 'r':
      session.refresh();
      return true;
    case 'i': {
      const { found } = session;
      if (found) session.set({ dialog: { kind: 'info', id: session.idOf(found) } });
      return true;
    }
    case 'o':
      if (dialogs) session.attempt(() => session.openImage());
      return true;
    case 'n':
      if (!dialogs || !session.storage.createImage) return true;
      if (event.shiftKey) session.attempt(() => session.imageOfFolder());
      else session.set({ dialog: { kind: 'image' } });
      return true;
    default:
      return false;
  }
}

/** The disks of the computer: how full they are, whether they are well, and how they are parted. */
export function DiskApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: DiskSession;
}): React.ReactElement {
  const t = useTranslation();
  const look = useLook(session);
  useStorage(session);
  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, look.chosen]);
  const sidebar = narrow ? aside : look.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  // A dialog that is gone leaves the keys to the window.
  const field = look.dialog !== null || look.task !== null;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(window, String(fields.current.ended));

  const { controls } = window;
  const buttons = controls && <WindowControls {...controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.set({ sidebar: !sidebar }))}
    />
  );
  const { found } = session;
  const ask = (
    kind: Exclude<DiskDialog['kind'], 'image' | 'image-password' | 'remove-snapshots'>,
    id?: string,
  ) => (id === undefined ? undefined : () => session.set({ dialog: { kind, id } }));
  const id = found && session.idOf(found);
  const can = (deed: Parameters<typeof mayDo>[2]): boolean =>
    found !== undefined && mayDo(session, found, deed);
  const disk = found && { disk: found.disk };
  const volume = found?.volume;
  const width = window.width - (sidebar ? SIDEBAR : 0);
  return (
    <Box
      boxRef={ground}
      dataKind="disk-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (field || !windowKeys(session, event)) return;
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
                ariaLabel: t('Disks'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <DiskSidebar session={session} />,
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
            <Tools>
              {!sidebar && toggle}
              <MenuTool
                label={t('View')}
                icon={SIGNS.view}
                items={viewMenu(session, look.devices, look.sidebar)}
              />
            </Tools>
            <Box style={{ layout: { flexGrow: 1 } }} />
            <Tools>
              <Tool label={t('First Aid')} icon={SIGNS.aid} action={ask('check', id)} />
              <Tool
                label={t('Partition')}
                icon={SIGNS.parts}
                action={
                  disk && mayDo(session, disk, 'partition')
                    ? ask('partition', disk.disk.id)
                    : undefined
                }
              />
              <Tool
                label={t('Erase')}
                icon={SIGNS.erase}
                action={can('erase') ? ask('erase', id) : undefined}
              />
              <Tool
                label={t('Restore')}
                icon={SIGNS.restore}
                action={can('restore') ? ask('restore', id) : undefined}
              />
              <Tool
                label={t(volume?.path === undefined ? 'Mount' : 'Unmount')}
                icon={volume?.path === undefined ? SIGNS.open : SIGNS.eject}
                action={
                  found && volume && (volume.path === undefined || can('unmount'))
                    ? () => session.toggleMount(found)
                    : undefined
                }
              />
            </Tools>
            <Tools>
              <Tool label={t('Info')} icon={SIGNS.info} keys="Meta+I" action={ask('info', id)} />
            </Tools>
          </Box>
          <DiskBody session={session} width={width} />
        </Box>
      </SidebarLayout>
      <DiskDialogs session={session} within={window.height} />
    </Box>
  );
}
