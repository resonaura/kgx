/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { Box, SidebarLayout, Text, WindowControls } from '@kgx/ui';
import { BARE, useBackdrop } from '../files.js';
import type { ProgramWindow } from '../host.js';
import { insertMarkdownLink } from './markdown/patch.js';
import type { EditorSession } from './session.js';
import { CodeSurface } from './surface/code-surface.js';
import { RichSurface } from './surface/rich-surface.js';
import { EditorDialogs } from './view/dialogs.js';
import { FindBar } from './view/find-bar.js';
import { FormatBar } from './view/format-bar.js';
import { EditorHeader, TabStrip } from './view/header.js';
import { MarkdownWorkspace } from './view/markdown-split.js';
import { column, Tool, Tools, useEditorState } from './view/parts.js';
import { RulerBar } from './view/ruler.js';
import { EditorSidebar } from './view/sidebar.js';
import { StatusBar } from './view/status-bar.js';
import { useTranslation } from '../../locale/i18n.js';
import { phraseWords } from '../../locale/phrase.js';
import { shownName } from './untitled.js';

const SIDEBAR = 216;

function handleWindowKey(session: EditorSession, event: HostKeyEvent): boolean {
  if (!(event.metaKey || event.ctrlKey)) return false;
  const key = event.key.toLowerCase();
  const { preferences } = session.state();
  const tab = session.activeTab();

  if (event.altKey) {
    if (key === 'f') {
      session.openFind(true);
      return true;
    }
    if (key === 's') {
      session.prefer({ showSidebar: !preferences.showSidebar });
      return true;
    }
    return false;
  }

  if (event.shiftKey) {
    if (key === 't') {
      session.toggleRichPlain();
      return true;
    }
    if (key === 'w' && tab.mode === 'rich') {
      session.prefer({ wrapToPage: !preferences.wrapToPage });
      return true;
    }
    if (key === 's') {
      session.askToSaveAs();
      return true;
    }
    if (key === 'o' && session.picksInside) {
      void session.openFromHost();
      return true;
    }
    if (key === 'g') {
      session.findStep(-1);
      return true;
    }
    return false;
  }

  switch (key) {
    case 'n':
      session.newDocument();
      return true;
    case 'o':
      session.askToOpen();
      return true;
    case 'w':
      // The last document goes with its window, and what is not saved in it is kept.
      if (session.state().tabs.length === 1) return false;
      session.closeTab(tab.id);
      return true;
    case 's':
      void session.saveActive();
      return true;
    case 'f':
      session.openFind(false);
      return true;
    case 'g':
      session.findStep(1);
      return true;
    case 'l':
      session.set({ dialog: { kind: 'goto' } });
      return true;
    case 'k':
      if (tab.mode === 'rich') {
        session.set({ dialog: { kind: 'link' } });
        return true;
      }
      if (tab.language === 'markdown') {
        session.act((draft) => insertMarkdownLink(draft));
        return true;
      }
      return false;
    case '1':
      if (tab.mode !== 'rich' && tab.language === 'markdown') {
        session.setMarkdownView('edit');
        return true;
      }
      return false;
    case '2':
      if (tab.mode !== 'rich' && tab.language === 'markdown') {
        session.setMarkdownView('split');
        return true;
      }
      return false;
    case '3':
      if (tab.mode !== 'rich' && tab.language === 'markdown') {
        session.setMarkdownView('preview');
        return true;
      }
      return false;
    case 'r':
      if (tab.mode === 'rich') {
        session.prefer({ showRuler: !preferences.showRuler });
        return true;
      }
      return false;
    case 'p':
      if (session.host.print) {
        session.printActive();
        return true;
      }
      return false;
    case ',':
      session.set({ dialog: { kind: 'settings' } });
      return true;
    case '=':
    case '+':
      session.zoom(1);
      return true;
    case '-':
      session.zoom(-1);
      return true;
    case '0':
      session.zoom(0);
      return true;
    default:
      return false;
  }
}

function NoticeBar({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
  const { notice } = useEditorState(session);
  if (!notice) return null;
  return (
    <Box
      role="status"
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          alignItems: 'center',
          justifyContent: 'between',
          padding: insets(5, 14),
          width: pct(100),
          flexShrink: 0,
        },
        material: new SolidMaterial(colorToken('accent', 0.14)),
      }}
    >
      <Text size={12} tone="primary">
        {phraseWords(notice, t)}
      </Text>
      <Tool
        label={t('Dismiss notice')}
        icon="close"
        width={22}
        action={() => session.set({ notice: null })}
      />
    </Box>
  );
}

function ActiveWorkspace({ session }: { readonly session: EditorSession }) {
  const t = useTranslation();
  const state = useEditorState(session);
  const tab = session.activeTab();
  React.useSyncExternalStore(tab.writer.subscribe, tab.writer.state, tab.writer.state);
  const hits = session.hits();
  const hitIndex = state.find ? state.find.index : 0;

  if (tab.mode === 'rich') {
    return (
      <RichSurface
        key={tab.id}
        writer={tab.writer}
        title={shownName(tab, t)}
        preferences={state.preferences}
        zoom={state.zoom}
        readOnly={tab.readOnly}
        hits={hits}
        hitIndex={hitIndex}
        focusNonce={state.focusNonce}
        onCopy={session.host.copy}
        {...(session.host.paste ? { onPaste: session.host.paste } : {})}
        onLink={session.host.openLink}
      />
    );
  }

  if (tab.language === 'markdown') {
    return <MarkdownWorkspace session={session} tab={tab} hits={hits} hitIndex={hitIndex} />;
  }

  return (
    <CodeSurface
      key={tab.id}
      writer={tab.writer}
      title={shownName(tab, t)}
      mode={tab.mode}
      language={tab.language}
      indent={tab.indent}
      preferences={state.preferences}
      zoom={state.zoom}
      readOnly={tab.readOnly}
      hits={hits}
      hitIndex={hitIndex}
      focusNonce={state.focusNonce}
      onCopy={session.host.copy}
      {...(session.host.paste ? { onPaste: session.host.paste } : {})}
    />
  );
}

/**
 * YuzuOS Editor: rich document editor (RTF, DOCX, DOC, ODT, HTML) and smart code / Markdown
 * editor with automatic language detection, syntax highlighting, and hanging-indent soft wrap.
 */
export function EditorApp({
  window,
  session,
}: {
  readonly window: ProgramWindow;
  readonly session: EditorSession;
}): React.ReactElement {
  const t = useTranslation();
  const { preferences } = useEditorState(session);
  const { controls } = window;
  useBackdrop(window, preferences.showSidebar ? SIDEBAR : 0);

  return (
    <Box
      dataKind="editor"
      onKeyDown={(event) => {
        if (handleWindowKey(session, event)) event.preventDefault();
      }}
      style={{ layout: { width: pct(100), height: pct(100) } }}
    >
      <SidebarLayout
        style={BARE}
        {...(preferences.showSidebar
          ? {
              sidebar: {
                width: SIDEBAR,
                ariaLabel: t('Document Navigator'),
                backdrop: window.backdrop !== undefined,
                header: (
                  <Box
                    style={{
                      layout: {
                        display: 'flex',
                        direction: 'row',
                        alignItems: 'center',
                        justifyContent: 'between',
                        height: px(36),
                        width: pct(100),
                      },
                    }}
                  >
                    {controls ? <WindowControls {...controls} /> : <Box />}
                    <Tools>
                      <Tool
                        label={t('Hide Sidebar')}
                        icon="panel-left"
                        action={() => session.prefer({ showSidebar: false })}
                      />
                    </Tools>
                  </Box>
                ),
                children: <EditorSidebar session={session} />,
              },
            }
          : {})}
      >
        <Box
          style={{
            layout: {
              ...column.layout,
              flexGrow: 1,
              width: pct(100),
              height: pct(100),
            },
            material: new SolidMaterial(colorToken('surface')),
          }}
        >
          <EditorHeader
            narrow={window.width - (preferences.showSidebar ? SIDEBAR : 0) < 640}
            session={session}
            {...(controls ? { controls } : {})}
          />
          <TabStrip session={session} />
          <FormatBar session={session} />
          <RulerBar session={session} />
          <FindBar session={session} />
          <NoticeBar session={session} />
          <Box style={{ layout: { ...column.layout, flexGrow: 1, width: pct(100) } }}>
            <ActiveWorkspace session={session} />
          </Box>
          <StatusBar session={session} />
        </Box>
      </SidebarLayout>
      <EditorDialogs session={session} />
    </Box>
  );
}
