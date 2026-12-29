/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  useContext,
  useMemo,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { StyleDesc } from '@kgx/react';
import { colorToken, type UiStyleSpec } from '@kgx/ir';
import { resolveColorToCss, type HostTextProps, type RenderContext } from '@kgx/host';
import { styleFor } from './style.js';

/** The lines of a page are this much higher than its letters, whatever their size. */
const LINE_HEIGHT = 1.4;
const TEXT_SIZE = 16;

/**
 * What the engine does not hand down as a page does. It gives a text the colour and the size of
 * the box around it, but not the height of its lines, which it takes from a rule of its own, and
 * the host cannot tell whether there is a colour to take.
 */
interface Scope {
  readonly size: number;
  readonly factor: number;
  readonly colored: boolean;
  readonly uppercase: boolean;
  /** Whether a line of words stays whole where there is no room for it. */
  readonly whole: boolean;
  /** Whether what is here stands among the words of a line. */
  readonly inline: boolean;
}

const ScopeContext = createContext<Scope>({
  size: TEXT_SIZE,
  factor: LINE_HEIGHT,
  colored: false,
  uppercase: false,
  whole: false,
  inline: false,
});

type Typography = UiStyleSpec['typography'];

function within(outer: Scope, typography: Typography): Scope {
  const { size, lineHeight, color, uppercase, whiteSpace } = typography ?? {};
  return {
    size: size ?? outer.size,
    // Up to four it is a part of the size, and above that a height in pixels.
    factor:
      lineHeight === undefined
        ? outer.factor
        : lineHeight <= 4
          ? lineHeight
          : lineHeight / (size ?? outer.size),
    colored: outer.colored || (color !== undefined && color.kind !== 'current'),
    uppercase: uppercase ?? outer.uppercase,
    whole: whiteSpace ? whiteSpace === 'nowrap' || whiteSpace === 'pre' : outer.whole,
    inline: false,
  };
}

const isWord = (child: ReactNode): child is string | number =>
  typeof child === 'string' || typeof child === 'number';

const isFragment = (
  child: ReactNode,
): child is ReactElement<{ readonly children?: ReactNode }, typeof Fragment> =>
  isValidElement(child) && child.type === Fragment;

const hasWords = (children: ReactNode): boolean =>
  isWord(children) ||
  (Array.isArray(children) && children.some(hasWords)) ||
  (isFragment(children) && hasWords(children.props.children));

/** The children of a box. Words among them become texts, and texts get what the box says of them. */
export function textScope(
  style: UiStyleSpec | undefined,
  children: ReactNode,
  context: RenderContext,
): ReactNode {
  const { size, lineHeight, color, uppercase, whiteSpace } = style?.typography ?? {};
  const words = hasWords(children);
  if (!words && !size && !lineHeight && !color && !uppercase && !whiteSpace) return children;
  return (
    <TextScope typography={style?.typography}>
      {words ? <Words context={context}>{children}</Words> : children}
    </TextScope>
  );
}

function TextScope({
  typography,
  children,
}: {
  readonly typography: Typography;
  readonly children: ReactNode;
}) {
  const outer = useContext(ScopeContext);
  const { size, lineHeight, color, uppercase, whiteSpace } = typography ?? {};
  const scope = useMemo(
    () => within(outer, { size, lineHeight, color, uppercase, whiteSpace }),
    [outer, size, lineHeight, color, uppercase, whiteSpace],
  );
  return <ScopeContext.Provider value={scope}>{children}</ScopeContext.Provider>;
}

/** Words next to each other are one text, as between two tags of a page. */
function Words({
  context,
  children,
}: {
  readonly context: RenderContext;
  readonly children: ReactNode;
}) {
  const parts: ReactNode[] = [];
  let run = '';
  const flush = () => {
    if (run.trim())
      parts.push(
        <KgxText key={`text-${parts.length}`} props={{ children: run }} context={context} />,
      );
    run = '';
  };
  for (const child of Children.toArray(children)) {
    if (isWord(child)) run += child;
    else {
      flush();
      if (hasWords(child) && isFragment(child))
        parts.push(
          <Words key={child.key} context={context}>
            {child.props.children}
          </Words>,
        );
      else parts.push(child);
    }
  }
  flush();
  return <>{parts}</>;
}

/**
 * A line of words with other things among them, such as code or a mark. The engine lays such
 * children out as boxes, so every word is one and they flow like a line of text.
 */
function flow(children: ReactNode, uppercase: boolean): ReactNode {
  const parts = Children.toArray(children);
  if (!parts.some((part) => isValidElement(part))) {
    const text = parts.join('');
    return uppercase ? text.toUpperCase() : text;
  }
  return parts.flatMap((part): ReactNode[] => {
    if (!isWord(part)) return [part];
    const text = uppercase ? String(part).toUpperCase() : String(part);
    return (text.match(/\s*\S+\s*/g) ?? [text]).map((word, index) => (
      <text key={`${String(index)}-${word}`}>{word}</text>
    ));
  });
}

/** The room around a piece of a line, such as code, lies over the lines next to it, as on a page. */
function overLines({ paddingTop = 0, paddingBottom = 0, borderWidth = 0 }: StyleDesc): StyleDesc {
  return { marginTop: -paddingTop - borderWidth, marginBottom: -paddingBottom - borderWidth };
}

/** A field is a text to the engine too, with lines as high as those of any other. */
export const fieldLine = (style: UiStyleSpec | undefined): number =>
  (style?.typography?.size ?? TEXT_SIZE) * LINE_HEIGHT;

export function KgxText({
  props,
  context,
  level,
  fallbackStyle,
}: {
  readonly props: HostTextProps;
  readonly context: RenderContext;
  readonly level?: number;
  readonly fallbackStyle?: StyleDesc;
}): ReactElement {
  const outer = useContext(ScopeContext);
  const { id, children, style, role, ariaLabel } = props;
  const typography = style?.typography;
  const mixed = Children.toArray(children).some((child) => isValidElement(child));
  const scope = { ...within(outer, typography), inline: mixed };
  const look = styleFor(style, context);
  const singleLine = Boolean(typography?.truncate) || typography?.maxLines === 1;
  const { display, direction } = style?.layout ?? {};
  const inRow = (display === 'flex' || display === 'inline-flex') && direction === undefined;
  return (
    <ScopeContext.Provider value={scope}>
      <text
        testId={id}
        role={role}
        aria-label={ariaLabel}
        aria-level={level}
        style={{
          ...(outer.colored
            ? {}
            : { color: resolveColorToCss(colorToken('textPrimary'), context.theme, false) }),
          ...fallbackStyle,
          ...(mixed ? { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline' } : {}),
          ...look,
          ...(outer.inline ? overLines(look) : {}),
          ...(mixed || inRow ? { flexDirection: 'row' as const } : {}),
          lineHeight: scope.size * scope.factor,
          ...(typography?.letterSpacing
            ? { letterSpacing: typography.letterSpacing * scope.size }
            : {}),
          ...(singleLine
            ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineClamp: 1 }
            : {
                ...(scope.whole ? { whiteSpace: 'nowrap' } : {}),
                ...(typography?.maxLines && typography.maxLines > 1
                  ? { lineClamp: typography.maxLines, textOverflow: 'ellipsis' as const }
                  : {}),
              }),
        }}
      >
        {flow(children, scope.uppercase)}
      </text>
    </ScopeContext.Provider>
  );
}
