/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import {
  Box,
  highlightCode,
  resolveWindowColors,
  ScrollView,
  useKgxUi,
  useSyntaxTheme,
  type SyntaxToken,
} from '@kgx/ui';
import { caret, indexOf, isCaret, partOf, rangeOf, wordAt } from '../model/choice.js';
import { insertText, removeChosen } from '../model/edit.js';
import type { FindHit } from '../model/find.js';
import { findMatchingBracket } from '../model/indent.js';
import { blockText, lengthOf } from '../model/runs.js';
import type { DocumentMode, Draft, EditorPreferences, IndentConfig, Spot } from '../model/types.js';
import type { EditorWriter } from '../model/writer.js';
import { CodeLine } from './code-line.js';
import { Field, type FieldHandle } from './field.js';
import { pressSurfaceKey } from './keys.js';
import type { FoundRange, LineColors } from './line.js';
import { accent, CLEAR, codeTypography } from './look.js';
import { boxOf, Places, type Probe } from './places.js';
import { Measure } from './probe.js';

export interface CodeSurfaceProps {
  readonly writer: EditorWriter;
  readonly title: string;
  readonly mode: Exclude<DocumentMode, 'rich'>;
  readonly language: string;
  readonly indent: IndentConfig;
  readonly preferences: EditorPreferences;
  readonly zoom: number;
  readonly readOnly: boolean;
  readonly hits: readonly FindHit[];
  readonly hitIndex: number;
  readonly focusNonce: number;
  readonly scrollRef?: (node: unknown) => void;
  readonly onScroll?: () => void;
  readonly onContentHeight?: (height: number) => void;
  readonly onCopy: (text: string) => void;
  readonly onPaste?: () => string | null | Promise<string | null>;
}

const NO_HITS: readonly FoundRange[] = [];
const NO_BRACKETS: readonly number[] = [];
const DOUBLE_CLICK_MS = 420;

const canScroll = (value: unknown): value is { scrollIntoView: (how?: object) => void } =>
  typeof value === 'object' &&
  value !== null &&
  'scrollIntoView' in value &&
  typeof value.scrollIntoView === 'function';

const beats = new WeakMap<Draft, number>();
let lastBeat = 0;
function beatOf(draft: Draft): number {
  const beat = beats.get(draft) ?? (lastBeat += 1);
  beats.set(draft, beat);
  return beat;
}

/**
 * Syntax-highlighted code, Markdown, and plain-text surface with line numbers,
 * hanging-indent soft wrapping, indent guides, bracket matching, and smart indentation.
 */
export function CodeSurface({
  writer,
  title,
  mode,
  language,
  indent,
  preferences,
  zoom,
  readOnly,
  hits,
  hitIndex,
  focusNonce,
  scrollRef,
  onScroll,
  onContentHeight,
  onCopy,
  onPaste,
}: CodeSurfaceProps): React.ReactElement {
  const { theme } = useKgxUi();
  const syntaxTheme = useSyntaxTheme();
  const dark = theme.mode === 'dark';
  const { draft } = React.useSyncExternalStore(writer.subscribe, writer.state, writer.state);
  const { blocks, choice } = draft;

  const [places] = React.useState(() => new Places());
  const [probe, setProbe] = React.useState<Probe | null>(null);
  const [focused, setFocused] = React.useState(false);
  const field = React.useRef<FieldHandle>(null);
  const content = React.useRef<unknown>(null);
  const caretNode = React.useRef<unknown>(null);
  const goal = React.useRef<number | null>(null);
  const press = React.useRef({ at: 0, x: 0, y: 0, count: 0, dragging: false });
  const pastedAt = React.useRef(0);
  const [corner, setCorner] = React.useState({ x: 0, y: 0 });

  const size = Math.round(preferences.codeFontSize * zoom * 2) / 2;
  const ids = React.useMemo(() => blocks.map(({ id }) => id), [blocks]);
  const lineTexts = React.useMemo(() => blocks.map(blockText), [blocks]);

  const highlightedLines = React.useMemo(() => {
    if (mode === 'plain' || language === 'plaintext') {
      return lineTexts.map((line): readonly SyntaxToken[] =>
        line === '' ? [] : [{ role: 'plain', text: line }],
      );
    }
    const source = lineTexts.map((line) => line.replaceAll('\t', ' ')).join('\n');
    return highlightCode(source, { language }).lines;
  }, [lineTexts, language, mode]);

  const headLineIndex = indexOf(blocks, choice.head.block);
  const bracketPair = React.useMemo(() => {
    if (mode === 'plain' || !isCaret(choice) || headLineIndex < 0) return null;
    return findMatchingBracket(lineTexts, headLineIndex, choice.head.at);
  }, [mode, choice, headLineIndex, lineTexts]);

  const range = rangeOf(draft);
  const single = isCaret(choice);
  const currentHit = hits[hitIndex];
  const digits = Math.max(2, String(blocks.length).length);
  const gutterWidth = Math.round(digits * size * 0.65 + 24);

  const colors = React.useMemo<LineColors>(
    () => ({
      chosen: focused ? accent(dark ? 0.38 : 0.28) : colorToken('textPrimary', 0.14),
      found: colorToken('hueAmber', dark ? 0.34 : 0.32),
      current: colorToken('hueOrange', dark ? 0.58 : 0.52),
      bracket: colorToken('accent', dark ? 0.32 : 0.24),
      link: resolveWindowColors(theme).link,
      caret: focused && single && !readOnly,
    }),
    [focused, dark, single, readOnly, theme],
  );

  const caretRef = React.useCallback((node: unknown) => {
    if (node !== null) caretNode.current = node;
  }, []);

  const focus = React.useCallback(() => field.current?.focus(), []);
  React.useEffect(() => {
    if (focusNonce > 0) focus();
  }, [focusNonce, focus]);

  const placeKey = `${choice.head.block}:${choice.head.at}`;
  const first = React.useRef(true);
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return undefined;
    }
    const timer = setTimeout(() => {
      const node = caretNode.current;
      if (canScroll(node)) node.scrollIntoView({ block: 'nearest' });
      const [box, outer] = [boxOf(node), boxOf(content.current)];
      if (box && outer) setCorner({ x: box.x - outer.x, y: box.y - outer.y });
    }, 30);
    return () => clearTimeout(timer);
  }, [placeKey]);

  const doCopy = (cut: boolean): void => {
    const now = writer.state().draft;
    if (isCaret(now.choice)) return;
    const r = rangeOf(now);
    const lines: string[] = [];
    for (let i = r.first; i <= r.last; i += 1) {
      const block = now.blocks[i];
      if (!block) continue;
      const part = partOf(r, i, block);
      if (part) lines.push(blockText(block).slice(part[0], part[1]));
    }
    onCopy(lines.join('\n'));
    if (cut && !readOnly) writer.act(removeChosen);
  };

  const onKey = (event: HostKeyEvent): boolean => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') goal.current = null;
    const used = pressSurfaceKey(event, {
      writer,
      mode,
      language,
      indent,
      smartIndent: preferences.smartIndent,
      autoClosePairs: preferences.autoClosePairs,
      readOnly,
      beside: (by) => {
        const box = boxOf(caretNode.current);
        if (!box) return null;
        goal.current ??= box.x;
        return places.beside(ids, choice.head, box, goal.current, by);
      },
      edge: (by) => {
        const box = boxOf(caretNode.current);
        const edges = box && places.edges(choice.head.block, box.y + box.height / 2);
        return edges ? { block: choice.head.block, at: edges[by < 0 ? 0 : 1] } : null;
      },
      copy: doCopy,
      paste: () => {
        const text = onPaste?.();
        pastedAt.current = Date.now();
        if (text == null) return false;
        const put = (found: string | null): void => {
          if (found !== null && !readOnly) writer.act((now) => insertText(now, found));
        };
        // Another process may have to be asked. What cannot be read is as an empty clipboard.
        if (typeof text === 'string') put(text);
        else void text.then(put, () => undefined);
        return true;
      },
      leave: () => {
        if (!single) writer.choose(caret(choice.head));
      },
    });
    if (used) field.current?.clear();
    return used;
  };

  const spotAt = (event: HostSurfacePointerEvent): Spot | null => {
    const found = places.at(ids, event.clientX, event.clientY);
    if (found?.probe) setProbe(found.probe);
    return found?.spot ?? null;
  };

  const down = (event: HostSurfacePointerEvent): void => {
    if (event.button !== 0) return;
    const { clientX: x, clientY: y } = event;
    const spot = spotAt(event);
    const block = blocks.find(({ id }) => id === spot?.block);
    if (!spot || !block || block.type !== 'text') return;
    goal.current = null;
    field.current?.clear();
    const before = press.current;
    const again =
      Date.now() - before.at < DOUBLE_CLICK_MS &&
      Math.abs(x - before.x) < 5 &&
      Math.abs(y - before.y) < 5;
    const count = again ? (before.count % 3) + 1 : 1;
    press.current = { at: Date.now(), x, y, count, dragging: true };

    if (event.shiftKey) {
      writer.choose({ anchor: choice.anchor, head: spot });
    } else if (count > 1) {
      const [from, to] = count === 2 ? wordAt(blockText(block), spot.at) : [0, lengthOf(block)];
      writer.choose({ anchor: { block: block.id, at: from }, head: { block: block.id, at: to } });
    } else {
      writer.choose(caret(spot));
    }
    event.setPointerCapture();
    setTimeout(focus, 0);
  };

  const move = (event: HostSurfacePointerEvent): void => {
    const { dragging, count, x, y } = press.current;
    if (!dragging || count > 1 || (event.buttons & 1) === 0) return;
    if (Math.abs(event.clientX - x) + Math.abs(event.clientY - y) < 3) return;
    const spot = spotAt(event);
    const { choice: now } = writer.state().draft;
    if (!spot || (spot.block === now.head.block && spot.at === now.head.at)) return;
    writer.choose({ anchor: now.anchor, head: spot });
  };

  const up = (): void => {
    press.current.dragging = false;
  };

  const learn = React.useCallback(
    (key: string, widths: readonly number[]) => {
      places.learn(key, widths);
      setProbe(null);
    },
    [places],
  );

  const hitsOf = (id: string): readonly FoundRange[] => {
    if (hits.length === 0) return NO_HITS;
    const own = hits.filter((other) => other.block === id);
    return own.length === 0
      ? NO_HITS
      : own.map((other) => ({ from: other.from, to: other.to, current: other === currentHit }));
  };

  const bracketsOf = (lineIdx: number): readonly number[] => {
    if (!bracketPair) return NO_BRACKETS;
    const list: number[] = [];
    if (bracketPair[0].line === lineIdx) list.push(bracketPair[0].at);
    if (bracketPair[1].line === lineIdx && bracketPair[1].at !== bracketPair[0].at) {
      list.push(bracketPair[1].at);
    }
    return list.length > 0 ? list : NO_BRACKETS;
  };

  return (
    <ScrollView
      ariaLabel={title}
      scrollPolicy={preferences.wordWrap ? 'vertical' : 'both'}
      scrollRef={scrollRef}
      onScroll={onScroll}
      style={{
        layout: { flexGrow: 1, minHeight: px(0), width: pct(100) },
        material: new SolidMaterial(colorToken('surface')),
      }}
    >
      <Box
        boxRef={content}
        onLayout={onContentHeight ? (dims) => onContentHeight(dims.height) : undefined}
        role="textbox"
        ariaLabel={title}
        dataKind="editor-code-surface"
        onPointerDownEvent={down}
        onPointerMoveEvent={move}
        onPointerUpEvent={up}
        onPointerCancel={up}
        style={{
          selectNone: true,
          cursor: 'text',
          layout: {
            position: 'relative',
            display: 'flex',
            direction: 'column',
            width: preferences.wordWrap ? pct(100) : undefined,
            minWidth: pct(100),
            minHeight: pct(100),
            padding: insets(10, 0, 64, 0),
          },
          border: { width: 0, style: 'none', color: CLEAR },
        }}
      >
        {blocks.map((block, index) => {
          if (block.type !== 'text') return null;
          const part = single ? null : partOf(range, index, block);
          const head = choice.head.block === block.id;
          return (
            <CodeLine
              key={block.id}
              block={block}
              lineNumber={index + 1}
              gutterWidth={gutterWidth}
              showLineNumbers={preferences.lineNumbers}
              active={preferences.highlightActiveLine && head}
              tokens={highlightedLines[index] ?? []}
              size={size}
              tabWidth={indent.width}
              wordWrap={preferences.wordWrap}
              hangingIndent={preferences.hangingIndentWrap}
              showGuides={preferences.indentGuides}
              showInvisibles={preferences.showInvisibles}
              dark={dark}
              syntaxTheme={syntaxTheme}
              places={places}
              chosenFrom={part?.[0] ?? -1}
              chosenTo={part?.[1] ?? -1}
              caret={head ? choice.head.at : null}
              beat={head ? beatOf(draft) : 0}
              found={hitsOf(block.id)}
              brackets={bracketsOf(index)}
              colors={colors}
              caretRef={caretRef}
            />
          );
        })}
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(Math.max(0, corner.x)), top: px(Math.max(0, corner.y)) },
            },
            pointerEvents: 'none',
          }}
        >
          <Field
            handle={field}
            label={title}
            description={lineTexts[headLineIndex] ?? ''}
            onKey={onKey}
            onText={(back, text) => {
              if (readOnly) return;
              goal.current = null;
              if (back === 0 && text.length > 1 && Date.now() - pastedAt.current < 600) {
                pastedAt.current = 0;
                writer.act((now) => insertText(now, text));
                field.current?.clear();
              } else if (
                writer.type(back, text, {
                  mode,
                  indent,
                  autoClosePairs: preferences.autoClosePairs,
                  smartIndent: preferences.smartIndent,
                })
              ) {
                field.current?.clear();
              }
            }}
            onFocusChange={setFocused}
          />
        </Box>
        {probe && (
          <Measure
            key={probe.key}
            probe={probe}
            base={codeTypography(size)}
            dark={dark}
            code
            syntaxTheme={syntaxTheme}
            onWidths={learn}
          />
        )}
      </Box>
    </ScrollView>
  );
}
