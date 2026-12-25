/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { corners, insets, pct, px, SolidMaterial } from '@kgx/ir';
import type { HostKeyEvent, HostSurfacePointerEvent, HostSurfaceWheelEvent } from '@kgx/host';
import { Box, Text, TextCaret, TypingField, useKeyStyle, type TypingFieldHandle } from '@kgx/ui';
import type { Cursor, CursorShape, Picture, Screen } from '../state/screen.js';
import type { BufferCellPos } from '../state/search.js';
import type { TerminalPalette } from '../theme.js';
import { Letters, NOTHING, RowView, inked, spanStyle, type Cell } from './row.js';

export type ConsoleCommand = 'search' | 'copy' | 'paste' | 'clear' | 'select-all';

export interface ConsoleHandle {
  readonly focus: () => void;
  /** Does what a shortcut would. */
  readonly run: (command: ConsoleCommand) => void;
}

export interface ConsoleProps {
  readonly screen: Screen;
  readonly palette: TerminalPalette;
  readonly label: string;
  readonly handle?: React.Ref<ConsoleHandle>;
  /** The size of the letters. */
  readonly size?: number;
  /** How the caret looks where the program does not say. */
  readonly shape?: CursorShape;
  readonly boldBright?: boolean;
  /** Alt sends Escape first; by the habit of the keyboard where it is left out. */
  readonly altIsMeta?: boolean;
  readonly autoFocus?: boolean;
  /** Its window is the one in use. In any other the caret is an outline and takes no keys. */
  readonly active?: boolean;
  readonly padding?: number;
  readonly onCopy: (text: string) => void;
  /** The text on the clipboard, or null where only the keyboard brings it. */
  readonly onPaste?: () => string | null | Promise<string | null>;
  readonly onSearch?: () => void;
  readonly onLink?: (url: string) => void;
  /** Keys that the window takes before the terminal. Tells whether it did. */
  readonly onKey?: (event: HostKeyEvent) => boolean;
  readonly onFocusChange?: (focused: boolean) => void;
}

const LINE = 1.3;
const SAMPLE = 'M'.repeat(40);
/** Two presses that are not further apart than this are one. */
const AGAIN = 420;
const WHEEL_LINE = 16;

interface Area {
  readonly x: number;
  readonly y: number;
  readonly width: number;
}
const isMeasured = (value: unknown): value is { getBoundingClientRect: () => Area } =>
  typeof value === 'object' &&
  value !== null &&
  'getBoundingClientRect' in value &&
  typeof value.getBoundingClientRect === 'function';

function Caret({
  cursor,
  picture,
  cell,
  palette,
  shape,
  focused,
  beat,
}: {
  readonly cursor: Cursor;
  readonly picture: Picture;
  readonly cell: Cell;
  readonly palette: TerminalPalette;
  readonly shape: CursorShape;
  readonly focused: boolean;
  readonly beat: number;
}): React.ReactElement {
  const { col, row, wide } = cursor;
  const look = cursor.shape ?? shape;
  const ink = inked(palette.cursor);
  const box = spanStyle(col, col + (wide ? 2 : 1), cell, ink);
  const run = picture.rows[row]?.runs.find((one) => col >= one.col && col < one.col + one.width);
  const under = run && [...run.text][run.width === run.text.length ? col - run.col : 0];
  return (
    <Box
      style={{
        layout: { position: 'absolute', inset: { left: px(0), top: px(row * cell.height) } },
        pointerEvents: 'none',
      }}
    >
      {!focused ? (
        <Box
          style={{
            ...box,
            material: new SolidMaterial(NOTHING),
            border: { width: 1, style: 'solid', color: ink },
          }}
        />
      ) : look === 'bar' ? (
        <Box style={{ layout: { position: 'absolute', inset: { left: px(col * cell.width) } } }}>
          <TextCaret
            caret={{ color: ink }}
            fontSize={cell.size}
            lineHeight={cell.height}
            beat={beat}
          />
        </Box>
      ) : look === 'underline' ? (
        <Box
          style={{
            ...box,
            layout: {
              ...box.layout,
              inset: { left: px(Math.round(col * cell.width)), top: px(cell.height - 2) },
              height: px(2),
            },
          }}
        />
      ) : (
        <>
          <Box style={box} />
          {under !== undefined && under.trim() !== '' && (
            <Letters
              run={{ col, width: wide ? 2 : 1, text: under, bold: run?.bold ?? false }}
              cell={cell}
              color={inked(palette.background)}
            />
          )}
        </>
      )}
    </Box>
  );
}

/** A terminal of elements of KGX. What is written to its {@link Screen} shows here. */
export function Console({
  screen,
  palette,
  label,
  handle,
  size = 13,
  shape = 'block',
  boldBright = true,
  altIsMeta,
  autoFocus = false,
  active = true,
  padding = 8,
  onCopy,
  onPaste,
  onSearch,
  onLink,
  onKey,
  onFocusChange,
}: ConsoleProps): React.ReactElement {
  const isMac = useKeyStyle() === 'command';
  const picture = React.useSyncExternalStore(screen.subscribe, screen.state, screen.state);
  const [measured, measure] = React.useState<{ size: number; width: number } | null>(null);
  const [area, setArea] = React.useState<{ width: number; height: number } | null>(null);
  const [focused, setFocused] = React.useState(false);
  const field = React.useRef<TypingFieldHandle>(null);
  const node = React.useRef<unknown>(null);
  const pastedAt = React.useRef(0);
  const beat = React.useRef(0);
  const last = React.useRef({ x: 0, y: 0 });
  const press = React.useRef<{
    at: number;
    x: number;
    y: number;
    count: number;
    /** Where a selection began. */
    from: BufferCellPos | null;
    /** The button that the program was told of. */
    told: number | null;
  }>({ at: 0, x: 0, y: 0, count: 0, from: null, told: null });

  const cell = React.useMemo<Cell | null>(
    () =>
      measured?.size === size
        ? { width: measured.width, height: Math.round(size * LINE), size }
        : null,
    [measured, size],
  );
  React.useEffect(() => {
    if (!cell || !area) return;
    screen.resize(Math.floor(area.width / cell.width), Math.floor(area.height / cell.height));
  }, [screen, cell, area]);
  React.useEffect(() => screen.setPalette(palette), [screen, palette]);

  const current = React.useRef(active);
  current.current = active;
  // Another window may come to the front before a focus that was put off.
  const focus = React.useCallback(() => {
    if (current.current) field.current?.focus();
  }, []);
  React.useEffect(() => {
    if (!autoFocus) return undefined;
    const timer = setTimeout(focus, 0);
    return () => clearTimeout(timer);
  }, [autoFocus, focus, screen]);
  // A terminal that goes away has the keyboard no longer.
  React.useEffect(() => () => screen.focus(false), [screen]);
  const changeFocus = (now: boolean): void => {
    setFocused(now);
    screen.focus(now);
    onFocusChange?.(now);
  };

  const before = React.useRef(active);
  React.useEffect(() => {
    if (before.current === active) return undefined;
    before.current = active;
    if (!active) {
      field.current?.blur();
      return undefined;
    }
    if (!autoFocus) return undefined;
    // The press that chose the window takes the keyboard to where it was, after this.
    const timer = setTimeout(focus, 0);
    return () => clearTimeout(timer);
  }, [active, autoFocus, focus]);

  /** Tells whether nothing is left for the field to do. */
  const run = (command: ConsoleCommand): boolean => {
    if (command === 'search') onSearch?.();
    else if (command === 'clear') screen.clear();
    else if (command === 'select-all') screen.chooseAll();
    else if (command === 'copy') {
      const text = screen.chosen();
      if (text !== '') onCopy(text);
    } else {
      const text = onPaste?.() ?? null;
      // The letters come in by the field where the program cannot read the clipboard.
      pastedAt.current = Date.now();
      if (text === null) return false;
      const put = (found: string | null): void => {
        if (found !== null) screen.paste(found);
      };
      // What cannot be read is as an empty clipboard.
      if (typeof text === 'string') put(text);
      else void text.then(put, () => undefined);
    }
    return true;
  };
  React.useImperativeHandle(handle, () => ({ focus, run: (command) => void run(command) }));

  const pressed = (event: HostKeyEvent): boolean => {
    if (onKey?.(event)) return true;
    const { key, ctrlKey: ctrl = false, altKey: alt = false, shiftKey: shift = false } = event;
    const cmd = event.metaKey ?? false;
    if (shift && !ctrl && !alt && !cmd) {
      const { rows } = screen.term;
      const by = { PageUp: 1 - rows, PageDown: rows - 1, Home: -Infinity, End: Infinity }[key];
      if (by !== undefined && screen.term.buffer.active.type === 'normal') {
        screen.scroll(by);
        return true;
      }
    }
    // Letters come by the field, which knows of every layout and of methods that compose them.
    const plain = [...key].length === 1 && !ctrl && !cmd && !(alt && (altIsMeta ?? !isMac));
    if (plain || key === 'Dead' || key === 'Process') return false;
    beat.current += 1;
    const outcome = screen.press(
      { key, ctrl, alt, shift, cmd },
      { isMac, ...(altIsMeta === undefined ? {} : { altIsMeta }) },
    );
    if (outcome.kind === 'action') return run(outcome.action);
    return outcome.kind === 'data';
  };

  const cellAt = (x: number, y: number): { col: number; row: number; half: number } => {
    const box = isMeasured(node.current) ? node.current.getBoundingClientRect() : null;
    if (!box || !cell || !area) return { col: 0, row: 0, half: 0 };
    // A window may be shown smaller than it is.
    const scale = box.width > 0 ? area.width / box.width : 1;
    const across = ((x - box.x) * scale) / cell.width;
    const col = Math.max(0, Math.min(picture.cols - 1, Math.floor(across)));
    const row = Math.floor(((y - box.y) * scale) / cell.height);
    return { col, row: Math.max(-1, Math.min(picture.rows.length, row)), half: across - col };
  };
  const inside = (row: number): number => Math.max(0, Math.min(picture.rows.length - 1, row));
  const held = (event: HostSurfacePointerEvent) => ({
    shift: event.shiftKey ?? false,
    alt: event.altKey ?? false,
    ctrl: event.ctrlKey ?? false,
  });

  const down = (event: HostSurfacePointerEvent): void => {
    const { clientX: x, clientY: y, button } = event;
    // The right button comes by itself in every host.
    if (button > 1) return;
    // A page moves the keyboard to what was pressed after this.
    setTimeout(focus, 0);
    const { col, row } = cellAt(x, y);
    const place = { line: screen.lineAt(inside(row)), col };
    if (picture.mouse && !event.shiftKey) {
      press.current.told = button;
      screen.mouse({ kind: 'press', button, col, row: inside(row), ...held(event) });
      event.setPointerCapture();
      return;
    }
    if (button === 1) {
      screen.paste(screen.chosen());
      return;
    }
    if ((isMac ? event.metaKey : event.ctrlKey) && onLink) {
      const link = screen.linkAt(place);
      if (link !== null) onLink(link);
      return;
    }
    const before = press.current;
    const again =
      Date.now() - before.at < AGAIN && Math.abs(x - before.x) < 5 && Math.abs(y - before.y) < 5;
    const count = again ? (before.count % 3) + 1 : 1;
    press.current = { at: Date.now(), x, y, count, from: count === 1 ? place : null, told: null };
    if (count === 1) screen.choose(null);
    else if (count === 2) screen.chooseWord(place);
    else screen.chooseLine(place.line);
    event.setPointerCapture();
  };
  const move = (event: HostSurfacePointerEvent): void => {
    const { clientX: x, clientY: y } = event;
    last.current = { x, y };
    const { from, told, x: startX, y: startY } = press.current;
    if (!from && !picture.mouse) return;
    const { col, row } = cellAt(x, y);
    if (picture.mouse && !from) {
      screen.mouse({
        kind: 'move',
        ...(told === null ? {} : { button: told }),
        col,
        row: inside(row),
        ...held(event),
      });
      return;
    }
    if (!from || (event.buttons & 1) === 0) return;
    if (Math.abs(x - startX) + Math.abs(y - startY) < 4) return;
    // Beyond the edge the text comes along.
    if (row < 0) screen.scroll(-1);
    else if (row >= picture.rows.length) screen.scroll(1);
    screen.choose({ start: from, end: { line: screen.lineAt(inside(row)), col } });
  };
  const up = (event?: HostSurfacePointerEvent): void => {
    const { told } = press.current;
    press.current.from = null;
    press.current.told = null;
    if (told === null || !event) return;
    const { col, row } = cellAt(event.clientX, event.clientY);
    screen.mouse({ kind: 'release', button: told, col, row: inside(row), ...held(event) });
  };
  const wheel = (event: HostSurfaceWheelEvent): void => {
    const { deltaY, deltaMode, clientX, clientY } = event;
    const { col, row } = cellAt(clientX, clientY);
    const lines =
      deltaMode === 2
        ? deltaY * picture.rows.length
        : deltaY / (deltaMode === 1 ? 1 : (cell?.height ?? WHEEL_LINE));
    screen.turn(lines, { col, row: inside(row) });
    event.preventDefault();
    event.stopPropagation?.();
  };
  const secondary = (point = last.current): void => {
    const { col, row } = cellAt(point.x, point.y);
    screen.mouse({ kind: 'press', button: 2, col, row: inside(row) });
    screen.mouse({ kind: 'release', button: 2, col, row: inside(row) });
    focus();
  };

  const { cursor, history, back, rows } = picture;
  const line = cell && cursor ? { x: cursor.col * cell.width, y: cursor.row * cell.height } : null;
  const track = (area?.height ?? 0) - 4;
  const thumb = Math.max(24, (track * rows.length) / (history + rows.length));
  return (
    <Box
      onPointerDownEvent={down}
      onPointerMoveEvent={move}
      onPointerUpEvent={up}
      onPointerCancel={() => up()}
      onWheelEvent={wheel}
      // Around the terminal there may be a menu for this button, unless the program wants it.
      onSecondaryPress={picture.mouse ? secondary : undefined}
      dataKind="console"
      style={{
        selectNone: true,
        cursor: picture.mouse ? 'default' : 'text',
        layout: {
          position: 'relative',
          width: pct(100),
          height: pct(100),
          padding: insets(padding),
          overflow: 'hidden',
        },
      }}
    >
      <Box
        ariaHidden
        onLayout={({ width }) => {
          if (width > 0) measure({ size, width: width / SAMPLE.length });
        }}
        style={{
          layout: {
            position: 'absolute',
            inset: { left: px(0), top: px(-200) },
            display: 'flex',
            direction: 'row',
          },
          pointerEvents: 'none',
          opacity: 0,
        }}
      >
        <Text key={size} mono size={size} style={{ typography: { whiteSpace: 'pre' } }}>
          {SAMPLE}
        </Text>
      </Box>
      <Box
        boxRef={node}
        role="textbox"
        ariaLabel={label}
        onLayout={setArea}
        style={{ layout: { position: 'relative', width: pct(100), height: pct(100) } }}
      >
        {cell &&
          rows.map((row, index) => (
            <RowView
              key={index}
              row={row}
              top={index * cell.height}
              cell={cell}
              palette={palette}
              chosen={picture.chosen[index] ?? null}
              found={picture.found[index] ?? []}
              boldBright={boldBright}
            />
          ))}
        {cell && cursor && (
          <Caret
            cursor={cursor}
            picture={picture}
            cell={cell}
            palette={palette}
            shape={shape}
            focused={focused && active}
            beat={beat.current}
          />
        )}
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { left: px(line?.x ?? 0), top: px(line?.y ?? 0) },
            },
            pointerEvents: 'none',
          }}
        >
          <TypingField
            handle={field}
            label={label}
            description=""
            onKey={(event) => {
              const used = pressed(event);
              if (used) field.current?.clear();
              return used;
            }}
            onText={(gone, text) => {
              beat.current += 1;
              screen.choose(null);
              if (gone === 0 && text.length > 1 && Date.now() - pastedAt.current < 600)
                screen.paste(text);
              else screen.type('\x7f'.repeat(gone) + text.replaceAll('\n', '\r'));
            }}
            onFocusChange={changeFocus}
          />
        </Box>
      </Box>
      {history > 0 && back > 0 && (
        <Box
          style={{
            layout: {
              position: 'absolute',
              inset: { right: px(2), top: px(2 + ((track - thumb) * (history - back)) / history) },
              width: px(6),
              height: px(thumb),
            },
            corners: corners(3),
            material: new SolidMaterial(inked(palette.scrollbarThumb)),
            pointerEvents: 'none',
          }}
        />
      )}
    </Box>
  );
}
