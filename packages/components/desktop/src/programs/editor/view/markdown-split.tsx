/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { Box } from '@kgx/ui';
import { caret, indexOf } from '../model/choice.js';
import type { FindHit } from '../model/find.js';
import { blocksToSource } from '../model/types.js';
import type { EditorSession, EditorTab } from '../session.js';
import { ScrollSyncController } from '../markdown/scroll-sync.js';
import { CodeSurface } from '../surface/code-surface.js';
import { CLEAR } from '../surface/look.js';
import { column, useEditorState } from './parts.js';
import { MarkdownPreview } from './preview.js';
import { useTranslation } from '../../../locale/i18n.js';
import { shownName } from '../untitled.js';

const DOUBLE_CLICK_MS = 350;

/**
 * Interactive Markdown workspace supporting Edit, Resizable Split (with double-click 50/50 reset
 * and bidirectional block-level scroll sync), and full-width Editable Preview modes.
 */
export function MarkdownWorkspace({
  session,
  tab,
  hits,
  hitIndex,
}: {
  readonly session: EditorSession;
  readonly tab: EditorTab;
  readonly hits: readonly FindHit[];
  readonly hitIndex: number;
}): React.ReactElement {
  const t = useTranslation();
  const state = useEditorState(session);
  const { draft } = React.useSyncExternalStore(
    tab.writer.subscribe,
    tab.writer.state,
    tab.writer.state,
  );
  const [splitPct, setSplitPct] = React.useState(50);
  const [dragging, setDragging] = React.useState(false);
  const containerWidthRef = React.useRef(800);
  const dragRef = React.useRef({ active: false, startX: 0, startPct: 50, lastDownAt: 0 });
  const [scrollSync] = React.useState(() => new ScrollSyncController());

  React.useEffect(() => () => scrollSync.dispose(), [scrollSync]);

  React.useEffect(() => {
    scrollSync.setEnabled(state.preferences.syncScroll && tab.markdownView === 'split');
  }, [scrollSync, state.preferences.syncScroll, tab.markdownView]);

  React.useEffect(() => {
    scrollSync.setLineCount(draft.blocks.length);
  }, [scrollSync, draft.blocks.length]);

  const activeLine = Math.max(1, indexOf(draft.blocks, draft.choice.head.block) + 1);
  const prevLineRef = React.useRef(activeLine);
  const fromPreviewRef = React.useRef(false);

  // Follow-cursor auto-scroll: when caret moves in the source editor, keep Preview aligned.
  React.useEffect(() => {
    if (prevLineRef.current === activeLine) return;
    prevLineRef.current = activeLine;
    if (fromPreviewRef.current) {
      fromPreviewRef.current = false;
      return;
    }
    if (tab.markdownView === 'split' && state.preferences.syncScroll) {
      scrollSync.scrollPaneToLine(activeLine, 'preview');
    }
  }, [activeLine, tab.markdownView, state.preferences.syncScroll, scrollSync]);

  const selectSourceLine = React.useCallback(
    (line: number) => {
      const target = tab.writer.state().draft.blocks[Math.max(0, line - 1)];
      if (!target) return;
      fromPreviewRef.current = true;
      tab.writer.choose(caret({ block: target.id, at: 0 }));
      if (tab.markdownView === 'split' && state.preferences.syncScroll) {
        scrollSync.scrollPaneToLine(line, 'editor');
      }
    },
    [tab.writer, tab.markdownView, state.preferences.syncScroll, scrollSync],
  );

  const editorScrollRef = React.useCallback(
    (node: unknown) => scrollSync.setEditorViewport(node),
    [scrollSync],
  );

  const source = tab.markdownView !== 'edit' ? blocksToSource(draft.blocks, 'lf') : '';

  const codePane = (
    <CodeSurface
      key={tab.id}
      writer={tab.writer}
      title={shownName(tab, t)}
      mode={tab.mode === 'rich' ? 'code' : tab.mode}
      language={tab.language}
      indent={tab.indent}
      preferences={state.preferences}
      zoom={state.zoom}
      readOnly={tab.readOnly}
      hits={hits}
      hitIndex={hitIndex}
      focusNonce={state.focusNonce}
      scrollRef={editorScrollRef}
      onScroll={() => scrollSync.onEditorScroll()}
      onContentHeight={(h) => scrollSync.setEditorContentHeight(h)}
      onCopy={session.host.copy}
      {...(session.host.paste ? { onPaste: session.host.paste } : {})}
    />
  );

  const previewPane = (
    <MarkdownPreview
      writer={tab.writer}
      source={source}
      size={state.preferences.fontSize * state.zoom}
      readOnly={tab.readOnly}
      activeSourceLine={activeLine}
      scrollSync={scrollSync}
      onCopy={session.host.copy}
      onLink={session.host.openLink}
      onSelectSourceLine={selectSourceLine}
    />
  );

  if (tab.markdownView === 'edit') {
    return (
      <Box
        key="md-mode-edit"
        motion={{
          initial: { opacity: 0.9 },
          animate: { opacity: 1 },
          durationMs: 140,
          ease: 'easeOut',
        }}
        style={{ layout: { ...column.layout, flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        {codePane}
      </Box>
    );
  }
  if (tab.markdownView === 'preview') {
    return (
      <Box
        key="md-mode-preview"
        motion={{
          initial: { opacity: 0.9 },
          animate: { opacity: 1 },
          durationMs: 160,
          ease: 'easeOut',
        }}
        style={{ layout: { ...column.layout, flexGrow: 1, minHeight: px(0), width: pct(100) } }}
      >
        {previewPane}
      </Box>
    );
  }

  const onHandleDown = (event: HostSurfacePointerEvent): void => {
    if (event.button !== 0) return;
    const now = Date.now();
    if (now - dragRef.current.lastDownAt < DOUBLE_CLICK_MS) {
      dragRef.current.lastDownAt = 0;
      setSplitPct(50);
      return;
    }
    dragRef.current = {
      active: true,
      startX: event.clientX,
      startPct: splitPct,
      lastDownAt: now,
    };
    setDragging(true);
    event.setPointerCapture();
  };

  const onHandleMove = (event: HostSurfacePointerEvent): void => {
    if (!dragRef.current.active) return;
    const total = Math.max(240, containerWidthRef.current);
    const deltaPct = ((event.clientX - dragRef.current.startX) / total) * 100;
    const clamped = Math.max(
      22,
      Math.min(78, Math.round((dragRef.current.startPct + deltaPct) * 10) / 10),
    );
    setSplitPct(clamped);
  };

  const onHandleUp = (): void => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    scrollSync.measure();
  };

  return (
    <Box
      key="md-mode-split"
      dataKind="editor-markdown-split"
      motion={{
        initial: { opacity: 0.92 },
        animate: { opacity: 1 },
        durationMs: 160,
        ease: 'easeOut',
      }}
      onLayout={(size) => {
        if (size.width > 0) containerWidthRef.current = size.width;
      }}
      style={{
        layout: {
          display: 'flex',
          direction: 'row',
          flexGrow: 1,
          minHeight: px(0),
          width: pct(100),
          overflow: 'hidden',
        },
      }}
    >
      <Box style={{ layout: { ...column.layout, width: pct(splitPct), flexShrink: 0 } }}>
        {codePane}
      </Box>

      <Box
        role="separator"
        ariaLabel={t('Resize editor and preview panes (double-click to reset)')}
        dataKind="editor-split-divider"
        onPointerDownEvent={onHandleDown}
        onPointerMoveEvent={onHandleMove}
        onPointerUpEvent={onHandleUp}
        onPointerCancel={onHandleUp}
        style={{
          layout: {
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: px(7),
            flexShrink: 0,
          },
          cursor: 'ew-resize',
          selectNone: true,
          material: new SolidMaterial(
            dragging ? colorToken('accent', 0.16) : colorToken('surfaceSecondary', 0.4),
          ),
          border: {
            width: 0,
            style: 'solid',
            color: CLEAR,
            sides: {
              left: { width: 1, color: colorToken('borderSubtle') },
              right: { width: 1, color: colorToken('borderSubtle') },
            },
          },
          states: {
            hover: { material: new SolidMaterial(colorToken('accent', 0.14)) },
          },
        }}
      >
        <Box
          ariaHidden
          style={{
            layout: { width: px(2.5), height: px(28) },
            corners: corners(2, 'round'),
            material: new SolidMaterial(
              dragging ? colorToken('accent') : colorToken('textMuted', 0.45),
            ),
          }}
        />
      </Box>

      <Box style={{ layout: { ...column.layout, flexGrow: 1, minWidth: px(0) } }}>
        {previewPane}
      </Box>
    </Box>
  );
}
