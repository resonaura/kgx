/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import { readingKey, useRtl } from '../../../adaptive/direction.js';
import { ContextMenu } from '../../kit/context-menu.js';
import { nowMs, useControllable } from '../../kit/controllable.js';
import { Stack } from '../../elements.js';
import { fill, useFileSelection, type Held, type View } from './entry.js';
import { gridOf, groupFiles, lineAway } from './groups.js';
import { filePath, sortFiles, type FileItem, type FileSort, type FileViewProps } from './model.js';
import { FileTable } from './table.js';
import { Columns, Gallery, Grid } from './views.js';
import { useSay } from '../../provider/language.js';

export function FileView(props: FileViewProps) {
  const t = useSay();
  const [selectionId, lead] = useControllable<string | null>(
    props.selection,
    null,
    props.onSelectionChange,
  );
  const [marked, mark] = React.useState<readonly string[]>([]);
  // One that was chosen from outside of the view stands alone.
  const known = props.selected ?? marked;
  const selected = React.useMemo(
    () => (selectionId === null ? [] : known.includes(selectionId) ? known : [selectionId]),
    [known, selectionId],
  );
  const choose = (ids: readonly string[], id: string | null) => {
    if (props.onSelectedChange) return props.onSelectedChange(ids, id);
    mark(ids);
    lead(id);
  };
  const select = (id: string | null) => choose(id === null ? [] : [id], id);
  const [sort, setSort] = useControllable<FileSort>(
    props.sort,
    { key: 'name' },
    props.onSortChange,
  );
  const [bounds, measure] = React.useState({ width: 580, height: 360 });
  const rtl = useRtl();
  const { foldersFirst } = props;
  const gathers = props.mode === 'icons' || props.mode === 'list';
  const groupBy = gathers ? props.groupBy : undefined;
  const groups = React.useMemo(
    () => groupFiles(sortFiles(props.items, sort, foldersFirst), groupBy, undefined, t),
    [props.items, sort, foldersFirst, groupBy],
  );
  const items = React.useMemo(() => groups.flatMap((group) => group.items), [groups]);
  const keyboardTarget = React.useRef<string | null>(null);
  const order = React.useRef<readonly string[]>([]);
  const held = React.useRef<Held | null>(null);
  const pressed = React.useRef<FileItem | null>(null);
  const dragged = React.useRef(false);
  const typed = React.useRef({ text: '', at: -Infinity });
  /** The end of a range that stays where it is. */
  const anchor = React.useRef<string | null>(null);
  const [target, aim] = React.useState<FileItem | null>(null);
  const extend = (id: string, among = order.current) => {
    const from = among.indexOf(anchor.current ?? selectionId ?? id);
    const to = among.indexOf(id);
    if (to < 0) return;
    const start = from < 0 ? to : from;
    anchor.current = among[start] ?? id;
    choose(among.slice(Math.min(start, to), Math.max(start, to) + 1), id);
  };
  const moveFocus = (id: string, among?: readonly FileItem[]) => {
    keyboardTarget.current = id;
    if (among)
      extend(
        id,
        among.map((item) => item.id),
      );
    else {
      anchor.current = null;
      select(id);
    }
  };
  const handleKey: View['handleKey'] = (event) => {
    const current = filePath(items, selectionId).at(-1);
    if (event.key === 'Escape') {
      event.stopPropagation();
      select(null);
      return;
    }
    const key = readingKey(event.key, rtl);
    const keys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (keys.includes(event.key) && !event.metaKey && !event.ctrlKey) {
      event.preventDefault();
      event.stopPropagation();
      const parent = filePath(items, selectionId).at(-2);
      const siblings = parent?.children ? sortFiles(parent.children, sort, foldersFirst) : items;
      const index = siblings.findIndex((entry) => entry.id === selectionId);
      const line = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : undefined;
      const columns = props.mode === 'icons' ? gridOf(bounds.width, props.iconSize).count : 1;
      if (key === 'ArrowLeft' && parent && props.mode === 'columns') {
        moveFocus(parent.id);
        return;
      }
      if (key === 'ArrowRight' && current?.children && props.mode === 'columns') {
        const first = sortFiles(current.children, sort, foldersFirst)[0];
        if (first) moveFocus(first.id);
        return;
      }
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? siblings.length - 1
            : index < 0
              ? 0
              : line === undefined || siblings !== items
                ? index + (line ?? (key === 'ArrowLeft' ? -1 : 1))
                : lineAway(groups, columns, index, line);
      const entry = siblings[Math.max(0, Math.min(siblings.length - 1, next))];
      if (entry) moveFocus(entry.id, event.shiftKey ? siblings : undefined);
      return;
    }
    if (event.key.toLowerCase() === 'a' && (event.metaKey || event.ctrlKey) && !event.shiftKey) {
      event.preventDefault();
      event.stopPropagation();
      choose(
        items.map((item) => item.id),
        selectionId ?? items[0]?.id ?? null,
      );
      return;
    }
    if (props.onFileKeyDown?.(event, current ?? null) === true) return;
    if (event.key === 'Enter' && current) {
      event.preventDefault();
      event.stopPropagation();
      props.onOpen?.(current);
      return;
    }
    if ([...event.key].length !== 1 || event.metaKey || event.ctrlKey || event.altKey) return;
    // Letters lead to the first name that begins with them.
    const now = nowMs();
    const text = (now - typed.current.at > 900 ? '' : typed.current.text) + event.key.toLowerCase();
    typed.current = { text, at: now };
    const parent = filePath(items, selectionId).at(-2);
    const among = parent?.children ? sortFiles(parent.children, sort, foldersFirst) : items;
    const found = among.find((item) => item.name.toLowerCase().startsWith(text));
    if (!found) return;
    event.preventDefault();
    event.stopPropagation();
    moveFocus(found.id);
  };
  const view: View = {
    ...useFileSelection(),
    keyboardTarget,
    handleKey,
    ...props,
    ...bounds,
    sort,
    items,
    groups,
    onSortChange: setSort,
    selection: selectionId,
    selected,
    onSelectedChange: (ids, id) => {
      anchor.current = null;
      choose(ids, id);
    },
    extend,
    order,
    held,
    pressed,
    dragged,
  };
  const content = (
    <Stack
      gapPx={0}
      onLayout={measure}
      style={{ layout: { ...fill.layout, overflow: 'hidden' } }}
      ariaLabel={t('Files')}
      tabIndex={0}
      {...(props.groundRef ? { boxRef: props.groundRef } : {})}
      onKeyDown={handleKey}
    >
      {items.length === 0 && props.empty !== undefined && !props.sprung ? (
        props.empty
      ) : props.mode === 'list' ? (
        <FileTable view={view} />
      ) : props.mode === 'columns' ? (
        <Columns view={view} />
      ) : props.mode === 'gallery' ? (
        <Gallery view={view} />
      ) : (
        <Grid view={view} />
      )}
    </Stack>
  );
  if (!props.menu) return content;
  return (
    <ContextMenu
      aria-label={target ? t('{name} actions', { name: target.name }) : t('Folder actions')}
      items={props.menu(target)}
      onOpenChange={(open) => {
        props.onMenuChange?.(open);
        if (!open) return;
        const item = pressed.current;
        pressed.current = null;
        aim(item);
        if (!item) select(null);
        else if (!selected.includes(item.id)) select(item.id);
      }}
      style={{ layout: { ...fill.layout, display: 'flex', direction: 'column' } }}
    >
      {content}
    </ContextMenu>
  );
}
