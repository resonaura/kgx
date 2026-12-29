/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  colorToken,
  corners,
  insets,
  px,
  pct,
  SolidMaterial,
  transparentColor,
  type UiStyleSpec,
  type ColorValue,
} from '@kgx/ir';
import type { HostKeyEvent } from '@kgx/host';
import { resolveWindowColors } from '../../../tokens/window.js';
import { useRetroLook, type RetroLook } from '../../../tokens/retro.js';
import { useKgxUi } from '../../context.js';
import { inkOn } from '../../kit/button/contrast.js';
import { Box, Pressable, Text, TextInput } from '../../elements.js';
import { nowMs } from '../../kit/controllable.js';
import type { FileGroup } from './groups.js';
import { shownName, stemOf, type FileItem, type FileSort, type FileViewProps } from './model.js';
import { useSay } from '../../provider/language.js';

export interface View extends FileViewProps {
  readonly width: number;
  readonly radius: (fallback: number) => number;
  readonly colors: ReturnType<typeof resolveWindowColors>;
  readonly retro?: RetroLook;
  readonly highlight: ColorValue;
  readonly ink: (active: boolean) => ColorValue;
  readonly handleKey: (event: HostKeyEvent) => void;
  readonly keyboardTarget: React.RefObject<string | null>;
  readonly height: number;
  readonly sort: FileSort;
  /** All entries of the folder, as they are gathered. */
  readonly groups: readonly FileGroup[];
  readonly selected: readonly string[];
  readonly onSelectedChange: (ids: readonly string[], lead: string | null) => void;
  /** Chooses all between the lead and this one. */
  readonly extend: (id: string) => void;
  /** The entries of the field that was pressed last, as they stand. */
  readonly order: React.RefObject<readonly string[]>;
  readonly held: React.RefObject<Held | null>;
  /** The entry under the secondary button. */
  readonly pressed: React.RefObject<FileItem | null>;
  readonly dragged: React.RefObject<boolean>;
  readonly onSortChange: (sort: FileSort) => void;
}

export const fill: UiStyleSpec = {
  layout: { minHeight: px(0), minWidth: px(0), flexGrow: 1, width: pct(100) },
};
export const flexible: UiStyleSpec = {
  layout: { minWidth: px(0), flexGrow: 1, flexShrink: 1 },
  typography: { truncate: true },
};
export function useFileSelection() {
  const { theme, design } = useKgxUi();
  const retro = useRetroLook();
  const desktop = design?.resolved.component('window').slot('frame').state === 'bound';
  const colors = resolveWindowColors(theme);
  const highlight = colors.selection;
  const foreground = inkOn(highlight, theme);
  return {
    colors,
    retro,
    radius: (fallback: number) =>
      retro ? retro.rowRadius : desktop ? Math.min(fallback, theme.palette.radii.inset) : fallback,
    highlight,
    ink: (active: boolean) =>
      retro ? retro.selectionInk(active) : active ? foreground : colorToken('textPrimary'),
  };
}
export const selection = (active: boolean) =>
  new SolidMaterial(active ? colorToken('accent') : transparentColor);

/** Keys held while the pointer went down. */
export interface Held {
  readonly range: boolean;
  readonly toggle: boolean;
}

/** Writes a name in its place. The part before the ending is chosen where the host can. */
function NameField({
  item,
  fresh,
  align,
  onDone,
}: {
  readonly item: FileItem;
  readonly fresh: boolean;
  readonly align: 'left' | 'center';
  readonly onDone: (name: string | null) => void;
}): React.ReactElement {
  const t = useSay();
  const [name, setName] = React.useState(item.name);
  const done = React.useRef(false);
  const begun = React.useRef(false);
  // Where a part of a text cannot be chosen, the proposal stands behind an empty field.
  const [proposed, propose] = React.useState(false);
  const finish = (value: string | null): void => {
    if (done.current) return;
    done.current = true;
    if (value === null || !proposed) return onDone(value);
    const typed = value.trim();
    const ending = item.children ? '' : item.name.slice(stemOf(item.name));
    onDone(typed === '' ? null : typed.includes('.') ? typed : typed + ending);
  };
  const ref = React.useCallback((node: unknown) => {
    // A renderer may hand over the same field with each frame.
    if (!node || typeof node !== 'object' || begun.current) return;
    begun.current = true;
    if ('focus' in node && typeof node.focus === 'function') node.focus();
    if ('setSelectionRange' in node && typeof node.setSelectionRange === 'function')
      node.setSelectionRange(0, item.children ? item.name.length : stemOf(item.name));
    else if (fresh) {
      propose(true);
      setName('');
    }
  }, []);
  return (
    <TextInput
      ariaLabel={t('File name')}
      autoFocus
      inputRef={ref}
      value={name}
      {...(proposed ? { placeholder: item.name } : {})}
      onChange={setName}
      onSubmit={() => finish(name)}
      onBlur={() => finish(name)}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Escape') finish(null);
        else if (event.key === 'Enter') finish(name);
        else return;
        event.preventDefault();
      }}
      style={{
        layout: { width: pct(100), minWidth: px(0), height: px(20), padding: insets(0, 4) },
        corners: corners(4),
        material: new SolidMaterial(colorToken('surfaceElevated')),
        border: { width: 1.5, style: 'solid', color: colorToken('accent') },
        typography: { size: 12, align, color: colorToken('textPrimary') },
      }}
    />
  );
}

/** The name of an entry, or the field for a new one. */
export function EntryName({
  item,
  view,
  size,
  style,
  align = 'left',
  weight,
}: {
  readonly item: FileItem;
  readonly view: View;
  readonly size: number;
  readonly style?: UiStyleSpec;
  readonly align?: 'left' | 'center';
  readonly weight?: 500;
}): React.ReactElement {
  if (view.renaming === item.id)
    return (
      <NameField
        key={item.id}
        item={item}
        fresh={view.unnamed === true}
        align={align}
        onDone={(name) => view.onRename?.(item, name)}
      />
    );
  return (
    <Text size={size} weight={weight} style={style}>
      {shownName(item, view.endings)}
    </Text>
  );
}

export function Entry({
  item,
  view,
  style,
  children,
}: {
  item: FileItem;
  view: View;
  style: UiStyleSpec;
  children: React.ReactNode;
}) {
  const last = React.useRef(-Infinity);
  /** The second click came too late for the time of this program, but it may be in time for the system. */
  const late = React.useRef(false);
  const ref = React.useRef<unknown>(null);
  const { onOpen, selection } = view;
  const lead = item.id === selection;
  const selected = view.selected.includes(item.id);
  const focus = () => {
    const target = ref.current;
    if (
      target &&
      typeof target === 'object' &&
      'focus' in target &&
      typeof target.focus === 'function'
    )
      target.focus();
  };
  React.useLayoutEffect(() => {
    if (!lead || view.keyboardTarget.current !== item.id) return;
    view.keyboardTarget.current = null;
    focus();
  }, [lead, item.id, view.keyboardTarget]);
  const activate = () => {
    if (view.dragged.current) return;
    view.keyboardTarget.current = null;
    focus();
    const held = view.held.current;
    view.held.current = null;
    late.current = false;
    if (held?.range || held?.toggle) {
      last.current = -Infinity;
      if (held.range) view.extend(item.id);
      else {
        const ids = selected
          ? view.selected.filter((id) => id !== item.id)
          : [...view.selected, item.id];
        view.onSelectedChange(ids, selected ? (ids.at(-1) ?? null) : item.id);
      }
      return;
    }
    const current = nowMs();
    if (current - last.current < 400 && lead) {
      last.current = -Infinity;
      onOpen?.(item);
    } else {
      late.current = lead && last.current > 0;
      last.current = current;
      view.onSelectedChange([item.id], item.id);
    }
  };
  // A field for a name cannot be inside of a button.
  if (view.renaming === item.id) return <Box style={style}>{children}</Box>;
  return (
    <Box
      onSecondaryPress={() => {
        view.pressed.current = item;
      }}
      style={{ layout: { flexShrink: 0 } }}
    >
      <Pressable
        pressableRef={ref}
        ariaLabel={item.name}
        ariaPressed={selected}
        style={style}
        onActivate={activate}
        // A busy machine hears of clicks late. The system knows when they were made.
        onDoublePress={() => {
          if (!late.current) return;
          late.current = false;
          last.current = -Infinity;
          onOpen?.(item);
        }}
        onKeyDown={(event) => {
          if (
            event.key === 'Enter' &&
            !selection &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey
          ) {
            event.stopPropagation();
            event.preventDefault();
            onOpen?.(item);
          } else view.handleKey(event);
        }}
      >
        {children}
      </Pressable>
    </Box>
  );
}
