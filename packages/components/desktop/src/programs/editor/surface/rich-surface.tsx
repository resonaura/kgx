/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { colorToken, corners, insets, pct, px, SolidMaterial, type ShadowSpec } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent } from '@kgx/host';
import { Box, KgxUiThemeScope, resolveWindowColors, ScrollView, useKgxUi } from '@kgx/ui';
import { numberedMap } from '../formats/markdown.js';
import { caret, chosenBlocks, isCaret, partOf, rangeOf, settled, wordAt } from '../model/choice.js';
import { insertBlocks, insertText, removeChosen } from '../model/edit.js';
import type { FindHit } from '../model/find.js';
import { blockText, lengthOf, marksAt } from '../model/runs.js';
import { toggleCheck } from '../model/style.js';
import type { Block, Choice, Draft, EditorPreferences, Spot } from '../model/types.js';
import type { EditorWriter } from '../model/writer.js';
import { Field, type FieldHandle } from './field.js';
import { pressSurfaceKey } from './keys.js';
import type { FoundRange, LineColors } from './line.js';
import { accent, baseTypography, lookKeyOf } from './look.js';
import { boxOf, Places, type Probe } from './places.js';
import { Measure } from './probe.js';
import { RICH_INDENT_STEP, RichLine } from './rich-line.js';
import { EditableTable, HorizontalRule } from './table.js';
import { useTranslation } from '../../../locale/i18n.js';

export interface RichSurfaceProps {
  readonly writer: EditorWriter;
  readonly title: string;
  readonly preferences: EditorPreferences;
  readonly zoom: number;
  readonly readOnly: boolean;
  readonly hits: readonly FindHit[];
  readonly hitIndex: number;
  readonly focusNonce: number;
  readonly onCopy: (text: string) => void;
  readonly onPaste?: () => string | null | Promise<string | null>;
  readonly onLink: (url: string) => void;
}

const NO_HITS: readonly FoundRange[] = [];
const DOUBLE_CLICK_MS = 420;
const PAGE_SHADOW: readonly ShadowSpec[] = [
  { offsetX: 0, offsetY: 2, blurRadius: 12, spreadRadius: 0, color: colorToken('shadow') },
];

const canScroll = (value: unknown): value is { scrollIntoView: (how?: object) => void } =>
  typeof value === 'object' &&
  value !== null &&
  'scrollIntoView' in value &&
  typeof value.scrollIntoView === 'function';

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
function beatOf(draft: Draft): number {
  const beat = beats.get(draft) ?? (lastBeat += 1);
  beats.set(draft, beat);
  return beat;
}

let copiedRich: { readonly text: string; readonly blocks: readonly Block[] } | null = null;

function RichSurfaceInner({
  writer,
  title,
  preferences,
  zoom,
  readOnly,
  hits,
  hitIndex,
  focusNonce,
  onCopy,
  onPaste,
  onLink,
}: RichSurfaceProps) {
  const t = useTranslation();
  const { theme } = useKgxUi();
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

  const size = Math.round(preferences.fontSize * zoom * 2) / 2;
  const ids = React.useMemo(() => blocks.map(({ id }) => id), [blocks]);
  const numbers = React.useMemo(() => numberedMap(blocks), [blocks]);
  const range = rangeOf(draft);
  const single = isCaret(choice);
  const currentHit = hits[hitIndex];

  const colors = React.useMemo<LineColors>(
    () => ({
      chosen: focused ? accent(dark ? 0.4 : 0.3) : colorToken('textPrimary', 0.15),
      found: colorToken('hueAmber', dark ? 0.34 : 0.32),
      current: colorToken('hueOrange', dark ? 0.58 : 0.52),
      bracket: colorToken('accent', dark ? 0.3 : 0.22),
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
    const picked = chosenBlocks(now);
    const plain = picked.map(blockText).join('\n');
    copiedRich = { text: plain, blocks: picked };
    onCopy(plain);
    if (cut && !readOnly) writer.act(removeChosen);
  };

  const applyPaste = (text: string): void => {
    writer.act((now) => {
      if (copiedRich && copiedRich.text.trimEnd() === text.replaceAll('\r\n', '\n').trimEnd()) {
        return insertBlocks(now, copiedRich.blocks);
      }
      return insertText(now, text);
    });
  };

  const onKey = (event: HostKeyEvent): boolean => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') goal.current = null;
    const used = pressSurfaceKey(event, {
      writer,
      mode: 'rich',
      indent: preferences.indent,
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
          if (found !== null && !readOnly) applyPaste(found);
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
    if (!spot || !block) return;
    const box = places.boxOfBlock(block.id);
    const inside = box !== null && y >= box.y && y <= box.y + box.height;
    if (block.type === 'table' && inside) return;
    if (block.type === 'text' && block.kind === 'check' && inside) {
      const start = box.x + block.indent * RICH_INDENT_STEP;
      if (x >= start && x < start + RICH_INDENT_STEP) return;
    }
    goal.current = null;
    field.current?.clear();
    const before = press.current;
    const again =
      Date.now() - before.at < DOUBLE_CLICK_MS &&
      Math.abs(x - before.x) < 5 &&
      Math.abs(y - before.y) < 5;
    const count = again ? (before.count % 3) + 1 : 1;
    press.current = { at: Date.now(), x, y, count, dragging: block.type === 'text' };

    if (block.type !== 'text' && inside) {
      writer.choose(whole(block));
    } else if ((event.metaKey || event.ctrlKey) && block.type === 'text') {
      const { link } = marksAt(block.runs, spot.at);
      if (link !== undefined) onLink(link);
      press.current.dragging = false;
    } else if (event.shiftKey) {
      writer.choose({ anchor: choice.anchor, head: spot });
    } else if (count > 1 && block.type === 'text') {
      const [from, to] = count === 2 ? wordAt(blockText(block), spot.at) : [0, lengthOf(block)];
      writer.choose({ anchor: { block: block.id, at: from }, head: { block: block.id, at: to } });
    } else {
      writer.choose(caret(spot));
    }
    if (press.current.dragging) event.setPointerCapture();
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

  const onCheck = React.useCallback(
    (id: string) => writer.act((now) => toggleCheck(now, [id])),
    [writer],
  );

  const hitsOf = (id: string): readonly FoundRange[] => {
    if (hits.length === 0) return NO_HITS;
    const own = hits.filter((other) => other.block === id);
    return own.length === 0
      ? NO_HITS
      : own.map((other) => ({ from: other.from, to: other.to, current: other === currentHit }));
  };

  const removeBlock = (block: Block): void =>
    writer.act((now) => removeChosen(settled({ blocks: now.blocks, choice: whole(block) })));

  const leaveObject = (from: Block, by: -1 | 1): void => {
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

  const probed =
    probe &&
    blocks.find(
      (block) =>
        block.type === 'text' && lookKeyOf(block.kind, preferences.fontFamily, size) === probe.look,
    );

  const documentBox = (
    <Box
      boxRef={content}
      role="textbox"
      ariaLabel={title}
      dataKind="editor-rich-surface"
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
          width: preferences.wrapToPage ? px(740) : pct(100),
          maxWidth: pct(100),
          minHeight: preferences.wrapToPage ? px(940) : pct(100),
          padding: preferences.wrapToPage ? insets(48, 56, 72, 56) : insets(20, 32, 64, 32),
        },
        ...(preferences.wrapToPage
          ? {
              material: new SolidMaterial(colorToken('surface')),
              corners: corners(6, 'superellipse', 1.4),
              border: { width: 1, style: 'solid', color: colorToken('borderSubtle') },
              shadows: PAGE_SHADOW,
            }
          : {}),
      }}
    >
      {blocks.map((block, index) => {
        const part = single ? null : partOf(range, index, block);
        const head = choice.head.block === block.id;
        if (block.type === 'text') {
          return (
            <RichLine
              key={block.id}
              block={block}
              number={numbers.get(block.id) ?? 1}
              fontFamily={preferences.fontFamily}
              size={size}
              defaultSpacing={preferences.lineSpacing}
              dark={dark}
              places={places}
              chosenFrom={part?.[0] ?? -1}
              chosenTo={part?.[1] ?? -1}
              caret={head ? choice.head.at : null}
              beat={head ? beatOf(draft) : 0}
              found={hitsOf(block.id)}
              colors={colors}
              caretRef={caretRef}
              placeholder={index === 0 && blocks.length === 1 ? t('Start writing…') : undefined}
              readOnly={readOnly}
              onCheck={onCheck}
            />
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
              <EditableTable
                block={block}
                size={size}
                chosen={chosen}
                readOnly={readOnly}
                onRows={(rows, typing) =>
                  writer.act((now) => replaced(now, { ...block, rows }), typing)
                }
                onRemove={() => removeBlock(block)}
                onLeave={(by) => leaveObject(block, by)}
              />
            ) : (
              <HorizontalRule chosen={chosen} />
            )}
          </Box>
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
          description={blockText(blocks.find(({ id }) => id === choice.head.block) ?? blocks[0]!)}
          onKey={onKey}
          onText={(back, text) => {
            if (readOnly) return;
            goal.current = null;
            if (back === 0 && text.length > 1 && Date.now() - pastedAt.current < 600) {
              pastedAt.current = 0;
              applyPaste(text);
              field.current?.clear();
            } else if (
              writer.type(back, text, {
                mode: 'rich',
                indent: preferences.indent,
                autoClosePairs: false,
                smartIndent: preferences.smartIndent,
              })
            ) {
              field.current?.clear();
            }
          }}
          onFocusChange={setFocused}
        />
      </Box>
      {probe && probed?.type === 'text' && (
        <Measure
          key={probe.key}
          probe={probe}
          base={baseTypography(probed.kind, preferences.fontFamily, size, preferences.lineSpacing)}
          dark={dark}
          onWidths={learn}
        />
      )}
    </Box>
  );

  return (
    <ScrollView
      ariaLabel={title}
      style={{
        layout: { flexGrow: 1, minHeight: px(0), width: pct(100) },
        material: new SolidMaterial(
          colorToken(preferences.wrapToPage ? 'surfaceSecondary' : 'surface'),
        ),
      }}
    >
      <Box
        style={{
          layout: {
            display: 'flex',
            direction: 'column',
            alignItems: preferences.wrapToPage ? 'center' : 'stretch',
            width: pct(100),
            minHeight: pct(100),
            padding: preferences.wrapToPage ? insets(24, 24, 40, 24) : insets(0),
          },
        }}
      >
        {documentBox}
      </Box>
    </ScrollView>
  );
}

/** Rich document surface supporting optional Light Paper scope and Wrap to Page mode. */
export function RichSurface(props: RichSurfaceProps): React.ReactElement {
  return props.preferences.lightPaper ? (
    <KgxUiThemeScope mode="light">
      <RichSurfaceInner {...props} />
    </KgxUiThemeScope>
  ) : (
    <RichSurfaceInner {...props} />
  );
}
