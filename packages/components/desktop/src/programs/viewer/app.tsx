/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, rgba, SolidMaterial } from '@kgx/ir';
import { Box, Row, SidebarLayout, Text, WindowControls } from '@kgx/ui';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { ViewerInspector } from './inspect/inspector.js';
import type { ViewerSession } from './session.js';
import { ContactSheet } from './sidebar/sheet.js';
import { ViewerSidebar } from './sidebar/sidebar.js';
import { useWindowKeys } from '../keys.js';
import { LeaveDialog } from './leave.js';
import { SignaturePadDialog, TextAnnotationDialog } from './markup/signature.js';
import { ViewerStage } from './stage/stage.js';
import { MarkupStrip } from './markup/strip.js';
import { ColorPanel } from './panels/color.js';
import { ExportSheet } from './panels/export.js';
import { DocumentTabs } from './panels/tabs.js';
import { SizeSheet } from './panels/size.js';
import { ViewerPill, ViewerTool } from './tool.js';
import { handleViewerKeys } from './keys.js';
import { HEADER, ViewerToolbar } from './toolbar.js';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';

const SIDEBAR = 192;
/** A window as narrow as this has no room for a sidebar beside the picture. */
const NARROW = 640;

/**
 * The viewer of YuzuOS: photos, films, and editable multi-page PDFs
 * with live film presets, organic 35mm grain, color grading, markup, and signatures.
 */
export function ViewerApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: ViewerSession;
}): React.ReactElement {
  const t = useTranslation();
  const state = React.useSyncExternalStore(
    session.view.subscribe,
    session.view.state,
    session.view.state,
  );
  const ground = useWindowKeys(window);
  const sidebar = state.sidebar && window.width >= NARROW;
  useBackdrop(window, sidebar ? SIDEBAR : 0);

  React.useEffect(() => {
    void session.ensureOpened();
  }, [session]);

  const { controls } = window;
  const { onClose } = controls ?? {};
  const buttons = controls && (
    <WindowControls
      {...controls}
      {...(onClose ? { onClose: () => void session.whenAllKept(onClose) } : {})}
    />
  );
  const marking =
    state.markupOpen && !state.contactSheet && (state.kind === 'image' || state.kind === 'pdf');
  const inspector = state.inspector && !state.contactSheet;

  return (
    <Box
      boxRef={ground}
      dataKind="viewer"
      tabIndex={0}
      onKeyDown={(event) => {
        if (handleViewerKeys(session, state, event)) {
          event.preventDefault();
          event.stopPropagation();
        }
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
                ariaLabel: 'Thumbnails',
                backdrop: window.backdrop !== undefined,
                header: (
                  <Row justify="between" align="center" style={{ layout: { height: px(36) } }}>
                    {buttons}
                    <ViewerPill>
                      <ViewerTool
                        label={t('Hide Thumbnails')}
                        icon="panel-left"
                        on
                        onPress={() => session.set({ sidebar: false })}
                      />
                      <ViewerTool
                        label={t('Contact Sheet')}
                        icon="layout-grid"
                        on={state.contactSheet}
                        onPress={() => session.set({ contactSheet: !state.contactSheet })}
                      />
                    </ViewerPill>
                  </Row>
                ),
                children: <ViewerSidebar session={session} state={state} />,
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'column',
              flexGrow: 1,
              minWidth: px(0),
              minHeight: px(0),
              height: pct(100),
            },
          }}
        >
          <ViewerToolbar
            session={session}
            state={state}
            buttons={buttons}
            aside={sidebar}
            width={window.width - (sidebar ? SIDEBAR : 78)}
          />
          {marking && <MarkupStrip session={session} state={state} />}
          <DocumentTabs session={session} state={state} />
          <Row
            align="stretch"
            gapPx={0}
            style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
          >
            {state.contactSheet ? (
              <ContactSheet session={session} state={state} />
            ) : (
              <ViewerStage session={session} state={state} />
            )}
            {inspector && <ViewerInspector session={session} state={state} />}
          </Row>
        </Box>
      </SidebarLayout>

      {state.notice && (
        <Row
          justify="center"
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(0), right: px(0), top: px(HEADER + 12) },
              zIndex: 40,
            },
            pointerEvents: 'none',
          }}
        >
          <Box
            role="status"
            motion={{
              initial: { opacity: 0, y: -8, scale: 0.94 },
              animate: { opacity: 1, y: 0, scale: 1 },
              durationMs: 180,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              layout: { padding: insets(6, 14) },
              corners: corners(99, 'round'),
              material: new SolidMaterial(rgba(16, 18, 26, 0.88)),
              border: { width: 1, style: 'solid', color: rgba(255, 255, 255, 0.16) },
              shadows: [{ offsetX: 0, offsetY: 6, blurRadius: 18, color: rgba(0, 0, 0, 0.28) }],
            }}
          >
            <Text size={12} weight={600} style={{ typography: { color: rgba(255, 255, 255) } }}>
              {phraseWords(state.notice, t)}
            </Text>
          </Box>
        </Row>
      )}

      {state.colorHud && state.kind === 'image' && (
        <ColorPanel session={session} state={state} room={window} />
      )}
      {state.sizeSheet && <SizeSheet session={session} state={state} />}
      {state.exportSheet && (
        <ExportSheet session={session} state={state} first={state.exportSheet} />
      )}
      {state.leaving && <LeaveDialog session={session} name={state.name} />}
      {state.signaturePadOpen && <SignaturePadDialog session={session} />}
      {state.textPrompt && <TextAnnotationDialog session={session} />}
    </Box>
  );
}
