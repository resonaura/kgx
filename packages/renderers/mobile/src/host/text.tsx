/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  Children,
  cloneElement,
  createContext,
  Fragment,
  isValidElement,
  useContext,
  type ReactNode,
} from 'react';
import { Text, type TextStyle, type ViewStyle } from 'react-native';
import type { UiStyleSpec } from '@kgx/ir';
import type { HostHeadingProps, HostTextProps, RenderContext } from '@kgx/host';
import { hiddenFromAccessibility, nativeRole } from './accessibility.js';
import { useNames, wordsOf } from './labels.js';
import { nativeStyle, rootTextStyle } from './style.js';

/** The line height the browser reset gives every page, as a multiple of the font size. */
export const LINE_HEIGHT = 1.4;

interface Scope {
  readonly text: TextStyle | undefined;
  /** The parent lays its children out side by side. */
  readonly row: boolean;
  /** The parent is a cell of a grid, which a child fills. */
  readonly cell: boolean;
}

/** What views hand down, as a page does through CSS, and whether this text is inside another. */
const ScopeContext = createContext<Scope>({ text: undefined, row: false, cell: false });
export const InsideText = createContext(false);

/** Always in the tree, so a view that gains a text colour keeps the state of its children. */
export function TextScope({
  style,
  row = false,
  cell = false,
  children,
}: {
  readonly style?: TextStyle;
  readonly row?: boolean;
  readonly cell?: boolean;
  readonly children?: ReactNode;
}): ReactNode {
  const outer = useContext(ScopeContext).text;
  const text = style ? { ...outer, ...style } : outer;
  return <ScopeContext.Provider value={{ text, row, cell }}>{children}</ScopeContext.Provider>;
}

export function useInheritedText(context: RenderContext): TextStyle {
  return { ...rootTextStyle(context), ...useContext(ScopeContext).text };
}

/**
 * Lets a view give up room the way it does in a browser. There every item shrinks to its content;
 * here none does unless told, and then without that limit. So a view next to others shrinks when
 * its width is not fixed, and one under others only when its style says its height may go to zero.
 */
export function useShrink(style: UiStyleSpec | undefined, box: ViewStyle): ViewStyle | undefined {
  const { row, cell } = useContext(ScopeContext);
  const layout = style?.layout;
  // Cells of one line are as high as the highest, and so is what is in them.
  if (cell && box.height === undefined && layout?.alignSelf === undefined) return { flexGrow: 1 };
  if (layout?.flexShrink !== undefined || layout?.position === 'absolute') return undefined;
  const gives = row ? typeof box.width !== 'number' : box.minHeight === 0;
  return gives ? { flexShrink: 1 } : undefined;
}

/** Whether this is next to others and keeps the width that what is in it takes, like a badge. */
export function useKeepsContent(style: UiStyleSpec | undefined, box: ViewStyle): boolean {
  const { row } = useContext(ScopeContext);
  const layout = style?.layout;
  return (
    row &&
    layout?.flexShrink === 0 &&
    !layout.flexGrow &&
    layout.position !== 'absolute' &&
    box.width === undefined
  );
}

/** A control keeps the room its label needs, unless it was asked to fill the row. */
export function useControlShrink(
  style: UiStyleSpec | undefined,
  box: ViewStyle,
): ViewStyle | undefined {
  const shrink = useShrink(style, box);
  if (shrink?.flexGrow) return shrink;
  const fills = !!style?.layout?.flexGrow || box.minWidth === 0 || typeof box.width === 'string';
  return fills ? shrink : undefined;
}

export const isRow = (box: ViewStyle): boolean =>
  box.flexDirection === 'row' || box.flexDirection === 'row-reverse';

const CONTEXTS: readonly unknown[] = [Symbol.for('react.context'), Symbol.for('react.provider')];

function isContext(type: unknown): boolean {
  return (
    typeof type === 'object' &&
    type !== null &&
    '$$typeof' in type &&
    CONTEXTS.includes(type.$$typeof)
  );
}

/** Bare strings are text in a browser and a crash inside a native view, so they get a `Text`. */
export function ViewChildren({
  context,
  children,
}: {
  readonly context: RenderContext;
  readonly children?: ReactNode;
}): ReactNode {
  const parts: ReactNode[] = [];
  let run: string[] = [];
  let texts = 0;
  const flush = () => {
    const text = run.join('');
    run = [];
    if (text.trim())
      parts.push(
        <NativeText key={`text-${texts++}`} props={{ children: text }} context={context} />,
      );
  };
  // `toArray` keys every child by its place, so two lists cannot collide and an element keeps its
  // state when a sibling before it appears.
  for (const child of Children.toArray(children)) {
    if (typeof child === 'string' || typeof child === 'number') {
      run.push(String(child));
      continue;
    }
    flush();
    if (isValidElement<{ readonly children?: ReactNode }>(child) && child.type === Fragment) {
      parts.push(
        <ViewChildren key={child.key} context={context}>
          {child.props.children}
        </ViewChildren>,
      );
    } else if (isValidElement<{ readonly children?: ReactNode }>(child) && isContext(child.type)) {
      // A provider draws nothing itself, so a bare string inside it still lands in this view.
      parts.push(
        cloneElement(
          child,
          undefined,
          <ViewChildren context={context}>{child.props.children}</ViewChildren>,
        ),
      );
    } else parts.push(child);
  }
  flush();
  return parts;
}

export function NativeText({
  props,
  context,
  heading,
}: {
  readonly props: HostTextProps & Pick<HostHeadingProps, 'level'>;
  readonly context: RenderContext;
  readonly heading?: boolean;
}): ReactNode {
  const inherited = useInheritedText(context);
  const nested = useContext(InsideText);
  const named = props.semantic === 'label' ? props.htmlFor : undefined;
  useNames(named, named ? wordsOf(props.children) : '');
  const own = nativeStyle(props.style, context);
  const typography = props.style?.typography;
  const size = own.fontSize ?? inherited.fontSize ?? 16;
  const lines =
    typography?.maxLines ??
    (typography?.truncate || typography?.whiteSpace === 'nowrap' ? 1 : undefined);
  const factor = typography?.lineHeight;
  // A factor counts from the size of the text itself, also when that comes from outside.
  const line = factor !== undefined && factor <= 4 ? { lineHeight: factor * size } : undefined;
  if (props.semantic === 'break') return <Text>{'\n'}</Text>;
  return (
    <InsideText.Provider value>
      <Text
        nativeID={props.id}
        role={
          heading
            ? 'heading'
            : (nativeRole(props.role) ?? (props.semantic === 'output' ? 'status' : undefined))
        }
        aria-label={props.ariaLabel}
        aria-live={props.ariaLive}
        {...hiddenFromAccessibility(props.ariaHidden)}
        numberOfLines={lines}
        // Text inside text already has its parent's style, and a line cannot shrink there.
        style={
          nested
            ? [own, line]
            : [{ flexShrink: 1, lineHeight: LINE_HEIGHT * size }, inherited, own, line]
        }
      >
        {props.children}
      </Text>
    </InsideText.Provider>
  );
}
