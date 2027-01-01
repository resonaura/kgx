/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, insets, pct, px } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import {
  Box,
  FlowchartDiagram,
  resolveDiagramGraph,
  resolveWindowColors,
  ScrollView,
  TypingField,
  useKgxUi,
  type DiagramGraph,
  type TypingFieldHandle,
} from '@kgx/ui';
import type { Library } from '../library/types.js';
import { caret, isCaret, partOf, rangeOf, settled, wordAt } from '../text/choice.js';
import { removeChosen } from '../text/edit.js';
import { numbered } from '../text/markdown.js';
import { blockText, lengthOf, marksAt } from '../text/runs.js';
import { check } from '../text/style.js';
import { resultsOf } from '../text/sums.js';
import type { Block, Choice, Draft, Spot } from '../text/types.js';
import type { Writer } from '../text/writer.js';
import { copy, pasteInto } from './clip.js';
import { FileView } from './file.js';
import type { Hit } from './find.js';
import { pressKey } from './keys.js';
import type { Found, LineColors } from './line.js';
import { Line } from './lines.js';
import { baseOf, accent, lookOf } from './look.js';
import { boxOf, Places, type Probe } from './places.js';
import { Measure } from './probe.js';
import { Table } from './table.js';
import { useTranslation } from '../../../locale/i18n.js';

export interface EditorProps {
  readonly writer: Writer;
  readonly library: Library;
  readonly title: string;
  readonly readOnly: boolean;
  /** Text size with the zoom of the window. */
  readonly size: number;
  readonly hits: readonly Hit[];
  readonly hit: number;
  /** Rises when the text is to take the keyboard. */
  readonly wanted: number;
  readonly above?: React.ReactNode;
  /** Goes on after the text, and scrolls with it. */
  readonly below?: React.ReactNode;
  /** Said where nothing is written yet. */
  readonly placeholder?: string;
  readonly onCopy: (text: string) => void;
  readonly onPaste?: () => string | null | Promise<string | null>;
  readonly onLink: (url: string) => void;
  readonly onOpenFile?: (file: string) => void;
  readonly onSave: (file: string) => void;
  readonly onFocusChange?: (focused: boolean) => void;
  /** The space around the text, for a window that is small. */
  readonly space?: { readonly side: number; readonly top: number; readonly bottom: number };
}

const canScroll = (value: unknown): value is { scrollIntoView: (how?: object) => void } =>
  typeof value === 'object' && value !== null && 'scrollIntoView' in value && typeof value.scrollIntoView === 'function';

const SPACE = { side: 28, top: 0, bottom: 60 } as const;
const NO_HITS: readonly Found[] = [];
const AGAIN = 420;

/** Blocks of an object are chosen whole: with both places beside them. */
const whole = (block: Block): Choice => ({
  anchor: { block: block.id, at: 0 },
  head: { block: block.id, at: 1 },
});

const replaced = (draft: Draft, next: Block): Draft => ({
  ...draft,
  blocks: draft.blocks.map((block) => (block.id === next.id ? next : block)),
});

const beats = new WeakMap<Draft, number>();
let lastBeat = 0;
/** A number of its own for every state of the text. */
function beatOf(draft: Draft): number {
  const beat = beats.get(draft) ?? (lastBeat += 1);
  beats.set(draft, beat);
  return beat;
}

/**
 * A text with styles, lists, tables and files. KGX lays out and paints all of it, the same in a
 * page and in the engine; a field that nobody sees takes the keyboard.
 */
export function Editor({
  writer,
  library,
  title,
  readOnly,
  size,
  hits,
  hit,
  wanted,
  above,
  below,
  placeholder,
  onCopy,
  onPaste,
  onLink,
  onOpenFile,
  onSave,
  onFocusChange,
  space = SPACE,
}: EditorProps) {
  const t = useTranslation();
  const { theme } = useKgxUi();
  const dark = theme.mode === 'dark';
  const { draft } = React.useSyncExternalStore(writer.subscribe, writer.state, writer.state);
  const { blocks, choice } = draft;
  const { files, preferences } = library;
  const [places] = React.useState(() => new Places());
  const [probe, setProbe] = React.useState<Probe | null>(null);
  const [focused, setFocused] = React.useState(false);
  const field = React.useRef<TypingFieldHandle>(null);
  const content = React.useRef<unknown>(null);
  const caretNode = React.useRef<unknown>(null);
  const goal = React.useRef<number | null>(null);
  const press = React.useRef({ at: 0, x: 0, y: 0, count: 0, dragging: false });
  const pastedAt = React.useRef(0);
  const [corner, setCorner] = React.useState({ x: 0, y: 0 });

  const ids = React.useMemo(() => blocks.map(({ id }) => id), [blocks]);
  const numbers = React.useMemo(() => numbered(blocks), [blocks]);
  const diagrams = React.useMemo(() => {
    const out = new Map<string, DiagramGraph>();
    let run: string[] = [];
    let lastId = '';
    const flush = (): void => {
      if (run.length >= 2 && lastId) {
        const graph = resolveDiagramGraph(run.join('\n'));
        if (graph) out.set(lastId, graph);
      }
      run = [];
      lastId = '';
    };
    for (const block of blocks) {
      if (block.type === 'text' && block.kind === 'mono') {
        run.push(blockText(block));
        lastId = block.id;
      } else {
        flush();
      }
    }
    flush();
    return out;
  }, [blocks]);
  const results = React.useMemo(
    () => (preferences.maths ? resultsOf(blocks) : null),
    [blocks, preferences.maths],
  );
  const range = rangeOf(draft);
  const single = isCaret(choice);
  const current = hits[hit];

  const colors = React.useMemo<LineColors>(
    () => ({
      chosen: focused ? accent(dark ? 0.42 : 0.34) : colorToken('textPrimary', 0.16),
      found: accent(0.3),
      current: accent(0.85),
      link: resolveWindowColors(theme).link,
      caret: focused && single && !readOnly,
    }),
    [focused, dark, single, readOnly, theme],
  );
  const caretRef = React.useCallback((node: unknown) => {
    if (node !== null) caretNode.current = node;
  }, []);

  const nameOf = (file: string): string => files[file]?.name ?? 'File';
  const focus = React.useCallback(() => field.current?.focus(), []);
  React.useEffect(() => {
    if (wanted > 0) focus();
  }, [wanted, focus]);
  const changeFocus = (now: boolean): void => {
    setFocused(now);
    onFocusChange?.(now);
  };

  // The place of the caret stays in sight, and methods that compose letters open beside it.
  const place = `${choice.head.block}:${choice.head.at}`;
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
  }, [place]);
  React.useEffect(() => {
    if (!current) return;
    writer.choose({
      anchor: { block: current.block, at: current.from },
      head: { block: current.block, at: current.to },
    });
  }, [writer, current]);

  const leave = (from: Block, by: -1 | 1): void => {
    const next = blocks[ids.indexOf(from.id) + by];
    writer.choose(
      caret(
        next?.type === 'text'
          ? { block: next.id, at: by < 0 ? lengthOf(next) : 0 }
          : { block: from.id, at: by < 0 ? 0 : 1 },
      ),
    );
    focus();
  };

  const onKey = (event: HostKeyEvent): boolean => {
    const upright = event.key === 'ArrowUp' || event.key === 'ArrowDown';
    if (!upright) goal.current = null;
    const used = pressKey(event, {
      writer,
      readOnly,
      sorted: preferences.sortChecked,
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
      copy: (cut) => void copy(writer, nameOf, onCopy, cut),
      paste: () => {
        const text = onPaste?.();
        // The letters come in by the field where the program cannot read the clipboard.
        pastedAt.current = Date.now();
        if (text == null) return false;
        const put = (found: string | null): void => {
          if (found !== null) writer.act((now) => pasteInto(now, found));
        };
        // Another process may have to be asked first. What cannot be read is as an empty clipboard.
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

  const chooseMore = (spot: Spot, count: number): void => {
    const block = blocks.find(({ id }) => id === spot.block);
    if (block?.type !== 'text' || count < 2) return;
    const [from, to] = count === 2 ? wordAt(blockText(block), spot.at) : [0, lengthOf(block)];
    writer.choose({ anchor: { block: block.id, at: from }, head: { block: block.id, at: to } });
  };

  const down = (event: HostSurfacePointerEvent): void => {
    if (event.button !== 0) return;
    const { clientX: x, clientY: y } = event;
    const spot = spotAt(event);
    const block = blocks.find(({ id }) => id === spot?.block);
    if (!spot || !block) return;
    const box = places.boxOfBlock(block.id);
    const inside = box !== null && y >= box.y && y <= box.y + box.height;
    if (block.type === 'table' && inside) return;
    if (block.type === 'text' && block.kind === 'check' && inside) {
      const start = box.x + block.indent * 24;
      if (x >= start && x < start + 24) return;
    }
    goal.current = null;
    field.current?.clear();
    const before = press.current;
    const again =
      Date.now() - before.at < AGAIN && Math.abs(x - before.x) < 5 && Math.abs(y - before.y) < 5;
    const count = again ? (before.count % 3) + 1 : 1;
    press.current = { at: Date.now(), x, y, count, dragging: block.type === 'text' };
    if (block.type !== 'text' && inside) writer.choose(whole(block));
    else if ((event.metaKey || event.ctrlKey) && block.type === 'text') {
      const { link } = marksAt(block.runs, spot.at);
      if (link !== undefined) onLink(link);
      press.current.dragging = false;
    } else if (event.shiftKey) writer.choose({ anchor: choice.anchor, head: spot });
    else if (count > 1) chooseMore(spot, count);
    else writer.choose(caret(spot));
    if (press.current.dragging) event.setPointerCapture();
    // A page moves the keyboard to what was pressed after this.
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
      // The first press in a word was answered by a guess.
      const { x, y, count, at } = press.current;
      const { draft: now } = writer.state();
      if (count !== 1 || !isCaret(now.choice) || Date.now() - at > 300) return;
      const better = places.at(
        now.blocks.map(({ id }) => id),
        x,
        y,
      );
      if (better) writer.choose(caret(better.spot));
    },
    [places, writer],
  );

  const removeBlock = (block: Block): void =>
    writer.act((now) => removeChosen(settled({ blocks: now.blocks, choice: whole(block) })));
  const onCheck = React.useCallback(
    (id: string) => writer.act((now) => check(now, [id], preferences.sortChecked)),
    [writer, preferences.sortChecked],
  );

  const hitsOf = (id: string): readonly Found[] => {
    if (hits.length === 0) return NO_HITS;
    const own = hits.filter((other) => other.block === id);
    return own.length === 0
      ? NO_HITS
      : own.map((other) => ({ from: other.from, to: other.to, current: other === current }));
  };
  const probed =
    probe && blocks.find((block) => block.type === 'text' && probeFits(block, probe, size));

  return (
    <ScrollView
      ariaLabel={title}
      style={{ layout: { flexGrow: 1, minHeight: px(0), width: pct(100) } }}
    >
      <Box
        boxRef={content}
        role="textbox"
        ariaLabel={title}
        dataKind="notes-text"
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
            width: pct(100),
            minHeight: pct(100),
            padding: insets(space.top, space.side, space.bottom, space.side),
          },
        }}
      >
        {above}
        {blocks.map((block, index) => {
          const part = single ? null : partOf(range, index, block);
          const head = choice.head.block === block.id;
          if (block.type === 'text') {
            const diagram = diagrams.get(block.id);
            return (
              <React.Fragment key={block.id}>
                <Line
                  block={block}
                  number={numbers.get(block.id) ?? 1}
                  size={size}
                  dark={dark}
                  places={places}
                  chosenFrom={part?.[0] ?? -1}
                  chosenTo={part?.[1] ?? -1}
                  caret={head ? choice.head.at : null}
                  beat={head ? beatOf(draft) : 0}
                  found={hitsOf(block.id)}
                  colors={colors}
                  caretRef={caretRef}
                  result={results?.get(block.id)}
                  placeholder={
                    index === 0 && blocks.length === 1 ? (placeholder ?? t('Title')) : undefined
                  }
                  readOnly={readOnly}
                  onCheck={onCheck}
                />
                {diagram && <FlowchartDiagram graph={diagram} />}
              </React.Fragment>
            );
          }
          const chosen = part !== null && part[0] === 0 && part[1] === 1;
          return (
            <Box
              key={block.id}
              boxRef={(node: unknown) => places.block(block.id, node)}
              style={{ layout: { width: pct(100) } }}
            >
              {block.type === 'table' ? (
                <Table
                  block={block}
                  size={size}
                  chosen={chosen}
                  readOnly={readOnly}
                  onRows={(rows, typing) =>
                    writer.act((now) => replaced(now, { ...block, rows }), typing)
                  }
                  onRemove={() => removeBlock(block)}
                  onLeave={(by) => leave(block, by)}
                />
              ) : (
                <FileView
                  block={block}
                  file={files[block.file]}
                  chosen={chosen}
                  readOnly={readOnly}
                  onSmall={(small) => writer.act((now) => replaced(now, { ...block, small }))}
                  {...(onOpenFile ? { onOpen: () => onOpenFile(block.file) } : {})}
                  onSave={() => onSave(block.file)}
                  onRemove={() => removeBlock(block)}
                />
              )}
            </Box>
          );
        })}
        {below}
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(Math.max(0, corner.x)), top: px(Math.max(0, corner.y)) },
            },
            pointerEvents: 'none',
          }}
        >
          <TypingField
            handle={field}
            label={title}
            description={blockText(
              blocks.find(({ id }) => id === choice.head.block) ?? {
                id: '',
                type: 'table',
                rows: [],
              },
            )}
            onKey={onKey}
            onText={(back, text) => {
              if (readOnly) return;
              goal.current = null;
              if (back === 0 && text.length > 1 && Date.now() - pastedAt.current < 600) {
                pastedAt.current = 0;
                writer.act((now) => pasteInto(now, text));
                field.current?.clear();
              } else if (writer.type(back, text)) field.current?.clear();
            }}
            onFocusChange={changeFocus}
          />
        </Box>
        {probe && probed?.type === 'text' && (
          <Measure
            key={probe.key}
            probe={probe}
            base={baseOf(probed.kind, size)}
            dark={dark}
            onWidths={learn}
          />
        )}
      </Box>
    </ScrollView>
  );
}

function probeFits(block: Block, probe: Probe, size: number): boolean {
  return block.type === 'text' && lookOf(block.kind, size) === probe.look;
}
