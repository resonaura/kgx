/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostKeyEvent } from '@kgx/host';
import { insets, pct, px } from '@kgx/ir';
import {
  Box,
  Button,
  Row,
  SearchField,
  SidebarLayout,
  Text,
  WindowControls,
  WINDOW_LIGHTS_INSET,
} from '@kgx/ui';
import { isOver } from '../../core/printing.js';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { formatMoment, useSystemTimeLocale } from '../../locale/system.js';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { useWindowKeys } from '../keys.js';
import { column, HEADER, Tool, Tools } from '../tools.js';
import type { PrintSession } from './session.js';
import { SIGNS } from './signs.js';
import { PrintDialogs } from './view/dialogs.js';
import { PrinterCard } from './view/header.js';
import { Target, useLook, usePrinting } from './view/parts.js';
import { Queue } from './view/queue.js';
import { PrintSidebar } from './view/sidebar.js';

const SIDEBAR = 230;
const BODY = 430;

function press(session: PrintSession, event: HostKeyEvent): boolean {
  const { port, host, job } = session;
  const key = event.key.toLowerCase();
  if (!event.metaKey && !event.ctrlKey) {
    if ((event.key !== 'Backspace' && event.key !== 'Delete') || !job) return false;
    session.attempt(() => port.cancel(job.id));
    return true;
  }
  if (event.altKey) {
    if (key !== 's' && key !== 'ß') return false;
    session.set({ sidebar: !session.view.state().sidebar });
    return true;
  }
  if (key === 'n' && port.add) session.set({ dialog: 'add' });
  else if (key === 'o' && host.open) session.attempt(() => session.choose());
  else if (key === 'r') session.attempt(() => port.refresh());
  else if (key === 'f') session.set({ searching: true });
  else return false;
  return true;
}

/** The printers of the computer, how they are, and what waits for them. */
export function PrintApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: PrintSession;
}): React.ReactElement {
  const t = useTranslation();
  const system = useSystemTimeLocale();
  const look = useLook(session);
  const { printers } = usePrinting(session);
  const { printer } = session;
  const narrow = window.width < SIDEBAR + BODY;
  const [aside, setAside] = React.useState(false);
  React.useEffect(() => setAside(false), [narrow, look.chosen]);
  const sidebar = narrow ? aside : look.sidebar;
  useBackdrop(window, sidebar ? SIDEBAR : 0);
  const field = look.dialog !== null || look.searching;
  const fields = React.useRef({ open: field, ended: 0 });
  if (fields.current.open !== field)
    fields.current = { open: field, ended: fields.current.ended + (field ? 0 : 1) };
  const ground = useWindowKeys(window, String(fields.current.ended));
  const width = window.width - (sidebar ? SIDEBAR : 0);

  const buttons = window.controls && <WindowControls {...window.controls} />;
  const toggle = (
    <Tool
      label={t(sidebar ? 'Hide Sidebar' : 'Show Sidebar')}
      icon="panel-left"
      action={() => (narrow ? setAside(!aside) : session.set({ sidebar: !sidebar }))}
    />
  );
  const paused = printer?.state === 'paused';
  const test = printer
    ? () =>
        session.attempt(() =>
          session.test(printer, t('Test Page'), [
            printer.name,
            printer.model,
            formatMoment(system, Date.now(), { dateStyle: 'long', timeStyle: 'short' }),
            '',
            t('If you can read this, the printer works.'),
          ]),
        )
    : undefined;
  return (
    <Box
      boxRef={ground}
      dataKind="print-app"
      tabIndex={0}
      onKeyDown={(event) => {
        if (field || !press(session, event)) return;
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
                ariaLabel: t('Printers'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <Tools>{toggle}</Tools>
                  </Row>
                ),
                children: <PrintSidebar session={session} />,
              },
            }
          : {})}
      >
        <Target
          session={session}
          id="body"
          printer={printer?.id}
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
                padding: insets(0, 14, 0, sidebar ? 16 : WINDOW_LIGHTS_INSET),
              },
            }}
          >
            {!sidebar && buttons}
            {!sidebar && <Tools>{toggle}</Tools>}
            <Tools>
              <Tool
                label={t(paused ? 'Resume Printer' : 'Pause Printer')}
                icon={paused ? SIGNS.resume : SIGNS.pause}
                action={
                  printer && printer.state !== 'offline'
                    ? () => session.togglePause(printer)
                    : undefined
                }
              />
              <Tool
                label={t('Show Printer Info')}
                icon={SIGNS.info}
                action={printer && (() => session.set({ dialog: 'info' }))}
              />
              <Tool
                label={t('Settings')}
                icon={SIGNS.settings}
                action={printer && (() => session.set({ dialog: 'settings' }))}
              />
              <Tool label={t('Test Page')} icon={SIGNS.test} action={test} />
            </Tools>
            <Box style={{ layout: { flexGrow: 1 } }} />
            {look.searching || look.query !== '' ? (
              <SearchField
                autoFocus={look.searching}
                aria-label={t('Search')}
                placeholder={t('Search')}
                value={look.query}
                onChange={(query) => session.set({ query })}
                onBlur={() => session.set({ searching: false })}
                style={{ layout: { width: px(Math.min(200, width - 260)) } }}
              />
            ) : (
              <Tools>
                <Tool
                  label={t('Search')}
                  icon="search"
                  keys="Meta+F"
                  action={() => session.set({ searching: true })}
                />
              </Tools>
            )}
          </Box>
          {look.trouble !== null && (
            <Box style={{ layout: { padding: insets(0, 18, 8, 18), flexShrink: 0 } }}>
              <Text size={12} tone="critical" role="alert">
                {phraseWords(look.trouble, t)}
              </Text>
            </Box>
          )}
          {printer ? (
            <>
              <PrinterCard
                printer={printer}
                waiting={
                  session.port
                    .state()
                    .jobs.filter((job) => job.printer === printer.id && !isOver(job)).length
                }
              />
              <Queue session={session} printer={printer} width={width} />
            </>
          ) : (
            <Box
              style={{
                layout: {
                  display: 'flex',
                  direction: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: px(12),
                  flexGrow: 1,
                },
              }}
            >
              <Text size={15} weight={600} tone="secondary">
                {t(printers.length === 0 ? 'No Printers' : 'Printers')}
              </Text>
              {session.port.add && (
                <Button onClick={() => session.set({ dialog: 'add' })}>{t('Add Printer…')}</Button>
              )}
            </Box>
          )}
        </Target>
      </SidebarLayout>
      <PrintDialogs session={session} />
    </Box>
  );
}
