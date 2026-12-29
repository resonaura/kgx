/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { HostSurfacePointerEvent } from '@kgx/host';
import { colorToken, corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import { Box, Text } from '../../elements.js';
import { ScrollView, TextArea } from '../../media.js';
import { DOC_ACCENT, DOC_CLEAR, docCodeTypography } from './look.js';
import { insertSourceBlockAfter, toggleInlineWrap } from './markdown-patch.js';
import { MarkdownPreview } from './markdown-preview.js';
import { MarkdownToolbar } from './markdown-toolbar.js';
import { ScrollSyncController } from './scroll-sync.js';
import type { MarkdownEditorMode } from './types.js';
import { useSay } from '../../provider/language.js';

export interface MarkdownEditorProps {
  readonly value: string;
  readonly onChange?: (value: string) => void;
  readonly mode?: MarkdownEditorMode;
  readonly defaultMode?: MarkdownEditorMode;
  readonly onModeChange?: (mode: MarkdownEditorMode) => void;
  readonly defaultSyncScroll?: boolean;
  readonly readOnly?: boolean;
  readonly height?: number;
  readonly fontSize?: number;
  readonly showToolbar?: boolean;
  readonly showStatusBar?: boolean;
  readonly ariaLabel?: string;
  readonly onCopy?: (text: string) => void;
  readonly onLink?: (url: string) => void;
}

const DOUBLE_CLICK_MS = 350;

/**
 * Classic reusable split Markdown Editor component with Notes-grade live Editable Preview,
 * bidirectional WASM + DOM block-level Scroll Sync, resizable split pane, formatting ribbon,
 * Mermaid/ASCII diagrams, and fluid `motion` transitions.
 */
export function MarkdownEditor({
  value,
  onChange,
  mode: controlledMode,
  defaultMode = 'split',
  onModeChange,
  defaultSyncScroll = true,
  readOnly = false,
  height = 480,
  fontSize = 14,
  showToolbar = true,
  showStatusBar = true,
  ariaLabel: ownAriaLabel,
  onCopy,
  onLink,
}: MarkdownEditorProps): React.ReactElement {
  const t = useSay();
  const ariaLabel = ownAriaLabel ?? t('Markdown editor');
  const [uncontrolledMode, setUncontrolledMode] = React.useState<MarkdownEditorMode>(defaultMode);
  const mode = controlledMode ?? uncontrolledMode;
  const [syncScroll, setSyncScroll] = React.useState(defaultSyncScroll);
  const [splitPct, setSplitPct] = React.useState(50);
  const [dragging, setDragging] = React.useState(false);
  const [activeLine, setActiveLine] = React.useState(1);

  const containerWidthRef = React.useRef(800);
  const dragRef = React.useRef({ active: false, startX: 0, startPct: 50, lastDownAt: 0 });

  const scrollSync = React.useMemo(() => new ScrollSyncController(), []);
  React.useEffect(() => () => scrollSync.dispose(), [scrollSync]);

  const lines = React.useMemo(() => value.split('\n'), [value]);
  const words = React.useMemo(() => {
    const trimmed = value.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [value]);

  React.useEffect(() => {
    scrollSync.setEnabled(syncScroll && mode === 'split');
  }, [scrollSync, syncScroll, mode]);

  React.useEffect(() => {
    scrollSync.setLineCount(lines.length);
  }, [scrollSync, lines.length]);

  const setMode = React.useCallback(
    (next: MarkdownEditorMode) => {
      if (controlledMode === undefined) setUncontrolledMode(next);
      onModeChange?.(next);
    },
    [controlledMode, onModeChange],
  );

  const editorViewportRef = React.useCallback(
    (node: unknown) => scrollSync.setEditorViewport(node),
    [scrollSync],
  );

  const onHandleDown = React.useCallback(
    (event: HostSurfacePointerEvent) => {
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
    },
    [splitPct],
  );

  const onHandleMove = React.useCallback((event: HostSurfacePointerEvent) => {
    if (!dragRef.current.active) return;
    const total = Math.max(240, containerWidthRef.current);
    const deltaPct = ((event.clientX - dragRef.current.startX) / total) * 100;
    const clamped = Math.max(
      24,
      Math.min(76, Math.round((dragRef.current.startPct + deltaPct) * 10) / 10),
    );
    setSplitPct(clamped);
  }, []);

  const onHandleUp = React.useCallback(() => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setDragging(false);
    scrollSync.measure();
  }, [scrollSync]);

  const appendBlock = React.useCallback(
    (blockLines: readonly string[]) => {
      if (readOnly || !onChange) return;
      const res = insertSourceBlockAfter(value, activeLine, blockLines);
      onChange(res.source);
      setActiveLine(res.insertedStartLine);
    },
    [readOnly, onChange, value, activeLine],
  );

  const wrapSelection = React.useCallback(
    (before: string, after: string = before) => {
      if (readOnly || !onChange) return;
      const res = toggleInlineWrap(value, value.length, value.length, before, after);
      onChange(res.text);
    },
    [readOnly, onChange, value],
  );

  const handleKeyDown = React.useCallback(
    (e: {
      readonly key: string;
      readonly meta?: boolean;
      readonly ctrl?: boolean;
      readonly preventDefault: () => void;
    }) => {
      if (!(e.meta || e.ctrl)) return;
      if (e.key === '1') {
        e.preventDefault();
        setMode('edit');
      } else if (e.key === '2') {
        e.preventDefault();
        setMode('split');
      } else if (e.key === '3') {
        e.preventDefault();
        setMode('preview');
      }
    },
    [setMode],
  );

  const roundedPct = Math.round(splitPct);

  return (
    <Box
      dataKind="kgx-markdown-editor"
      onKeyDown={handleKeyDown}
      style={{
        layout: {
          display: 'flex',
          direction: 'column',
          width: pct(100),
          height: px(height),
          overflow: 'hidden',
        },
        corners: corners(10, 'superellipse', 1.4),
        material: new SolidMaterial(colorToken('surface')),
        border: { width: 1, color: colorToken('border') },
      }}
    >
      {showToolbar && (
        <MarkdownToolbar
          mode={mode}
          syncScroll={syncScroll}
          editable={!readOnly && onChange !== undefined}
          onMode={setMode}
          onToggleSync={() => setSyncScroll((v) => !v)}
          onWrap={wrapSelection}
          onInsertBlock={appendBlock}
        />
      )}

      <Box
        onLayout={(dims) => {
          if (dims.width > 0) containerWidthRef.current = dims.width;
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
        {(mode === 'edit' || mode === 'split') && (
          <Box
            key={`md-edit-${mode}`}
            motion={{
              initial: { opacity: 0.88 },
              animate: { opacity: 1 },
              durationMs: 150,
              ease: 'easeOut',
            }}
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                width: mode === 'split' ? pct(splitPct) : pct(100),
                minWidth: px(0),
                height: pct(100),
                flexShrink: 0,
              },
            }}
          >
            <ScrollView
              ariaLabel={t('{name} source', { name: ariaLabel })}
              scrollRef={editorViewportRef}
              onScroll={() => scrollSync.onEditorScroll()}
              style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
            >
              <Box
                onLayout={(dims) => scrollSync.setEditorContentHeight(dims.height)}
                style={{
                  layout: {
                    display: 'flex',
                    direction: 'column',
                    width: pct(100),
                    minHeight: pct(100),
                    flexShrink: 0,
                    padding: insets(16, 20, 64, 20),
                  },
                }}
              >
                <TextArea
                  ariaLabel={t('{name} source input', { name: ariaLabel })}
                  value={value}
                  readOnly={readOnly}
                  onChange={(next) => onChange?.(next)}
                  rows={Math.max(18, lines.length + 4)}
                  style={{
                    layout: { width: pct(100), flexGrow: 1, flexShrink: 0 },
                    material: new SolidMaterial(DOC_CLEAR),
                    typography: {
                      ...docCodeTypography(Math.max(12, fontSize - 1)),
                      lineHeight: 1.55,
                    },
                  }}
                />
              </Box>
            </ScrollView>
          </Box>
        )}

        {mode === 'split' && (
          <Box
            role="separator"
            ariaLabel={t('Resize markdown split (double-click to reset)')}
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
                dragging ? colorToken('accent', 0.22) : colorToken('surfaceSecondary', 0.45),
              ),
              border: {
                width: 0,
                style: 'solid',
                color: DOC_CLEAR,
                sides: {
                  left: { width: 1, color: colorToken('border', 0.65) },
                  right: { width: 1, color: colorToken('border', 0.65) },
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
                material: new SolidMaterial(dragging ? DOC_ACCENT : colorToken('textMuted', 0.4)),
              }}
            />
          </Box>
        )}

        {(mode === 'preview' || mode === 'split') && (
          <Box
            key={`md-preview-${mode}`}
            motion={{
              initial: { opacity: 0.88 },
              animate: { opacity: 1 },
              durationMs: 150,
              ease: 'easeOut',
            }}
            style={{
              layout: {
                display: 'flex',
                direction: 'column',
                flexGrow: 1,
                minWidth: px(0),
                height: pct(100),
              },
            }}
          >
            <MarkdownPreview
              source={value}
              size={fontSize}
              readOnly={readOnly}
              activeSourceLine={activeLine}
              scrollSync={scrollSync}
              onChange={(next) => onChange?.(next)}
              onSelectSourceLine={(line) => {
                setActiveLine(line);
                if (mode === 'split' && syncScroll) scrollSync.scrollPaneToLine(line, 'editor');
              }}
              onCopy={onCopy}
              onLink={onLink}
            />
          </Box>
        )}
      </Box>

      {showStatusBar && (
        <Box
          style={{
            layout: {
              display: 'flex',
              direction: 'row',
              alignItems: 'center',
              justifyContent: 'between',
              // Larger type needs a higher bar, and on a narrow one a second line.
              minHeight: px(24),
              gap: px(8),
              padding: insets(0, 12),
              flexShrink: 0,
            },
            material: new SolidMaterial(colorToken('surfaceSecondary', 0.45)),
            border: {
              width: 0,
              style: 'solid',
              color: DOC_CLEAR,
              sides: { top: { width: 1, color: colorToken('border', 0.5) } },
            },
          }}
        >
          <Text size={10.5} tone="muted">
            {t('{lines} lines · {words} words · {characters} chars', {
              lines: lines.length,
              words,
              characters: value.length,
            })}
          </Text>
          <Text size={10.5} tone="muted">
            {mode === 'split'
              ? syncScroll
                ? t('Split {left}/{right} · Sync On', { left: roundedPct, right: 100 - roundedPct })
                : t('Split {left}/{right}', { left: roundedPct, right: 100 - roundedPct })
              : mode === 'preview'
                ? t('Editable Preview')
                : t('Source')}
          </Text>
        </Box>
      )}
    </Box>
  );
}
