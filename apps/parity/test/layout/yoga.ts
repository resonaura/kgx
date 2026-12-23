/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * The layout of a phone. React Native for the web hands the styles to a browser, whose layout is
 * another one, so pictures of it cannot show what goes wrong on a phone only. Here the same views
 * are laid out with Yoga, in the mode that React Native runs it in.
 */
import Yoga, {
  Align,
  Direction,
  Display,
  Edge,
  Errata,
  FlexDirection,
  Gutter,
  Justify,
  MeasureMode,
  Overflow,
  PositionType,
  Wrap,
  type Node as YogaNode,
} from 'yoga-layout';

export interface Bounds {
  readonly width: number;
  readonly height: number;
}

type Length = number | `${number}%`;

const DIRECTIONS: Readonly<Record<string, FlexDirection>> = {
  row: FlexDirection.Row,
  'row-reverse': FlexDirection.RowReverse,
  column: FlexDirection.Column,
  'column-reverse': FlexDirection.ColumnReverse,
};
const ALIGNS: Readonly<Record<string, Align>> = {
  'flex-start': Align.FlexStart,
  center: Align.Center,
  'flex-end': Align.FlexEnd,
  stretch: Align.Stretch,
  baseline: Align.Baseline,
};
const JUSTIFIES: Readonly<Record<string, Justify>> = {
  'flex-start': Justify.FlexStart,
  center: Justify.Center,
  'flex-end': Justify.FlexEnd,
  'space-between': Justify.SpaceBetween,
  'space-around': Justify.SpaceAround,
  'space-evenly': Justify.SpaceEvenly,
};
const OVERFLOWS: Readonly<Record<string, Overflow>> = {
  scroll: Overflow.Scroll,
  hidden: Overflow.Hidden,
};
const EDGES = [
  ['', Edge.All],
  ['Horizontal', Edge.Horizontal],
  ['Vertical', Edge.Vertical],
  ['Left', Edge.Left],
  ['Right', Edge.Right],
  ['Top', Edge.Top],
  ['Bottom', Edge.Bottom],
] as const;
/** About as wide and as high as letters of body text are. Only the wrapping matters here. */
const LETTER = 7;
const LINE = 18;

const config = Yoga.Config.create();
config.setErrata(Errata.All);

const isLength = (value: unknown): value is Length =>
  typeof value === 'number' || (typeof value === 'string' && /^-?[\d.]+%$/.test(value));

function build(element: Element, nodes: Map<Element, YogaNode>): YogaNode {
  const node = Yoga.Node.create(config);
  nodes.set(element, node);
  const style = JSON.parse(element.getAttribute('data-style') ?? '{}') as Record<string, unknown>;
  const length = (name: string, set: (value: Length) => void) => {
    const value = style[name];
    if (isLength(value)) set(value);
  };
  const number = (name: string, set: (value: number) => void) => {
    const value = style[name];
    if (typeof value === 'number') set(value);
  };
  const word = <T>(name: string, words: Readonly<Record<string, T>>, set: (value: T) => void) => {
    const value = words[String(style[name])];
    if (value !== undefined) set(value);
  };
  length('width', (value) => node.setWidth(value));
  length('height', (value) => node.setHeight(value));
  length('minWidth', (value) => node.setMinWidth(value));
  length('minHeight', (value) => node.setMinHeight(value));
  length('maxWidth', (value) => node.setMaxWidth(value));
  length('maxHeight', (value) => node.setMaxHeight(value));
  length('flexBasis', (value) => node.setFlexBasis(value));
  number('flex', (value) => node.setFlex(value));
  number('flexGrow', (value) => node.setFlexGrow(value));
  number('flexShrink', (value) => node.setFlexShrink(value));
  number('aspectRatio', (value) => node.setAspectRatio(value));
  number('gap', (value) => node.setGap(Gutter.All, value));
  number('rowGap', (value) => node.setGap(Gutter.Row, value));
  number('columnGap', (value) => node.setGap(Gutter.Column, value));
  word('flexDirection', DIRECTIONS, (value) => node.setFlexDirection(value));
  word('alignItems', ALIGNS, (value) => node.setAlignItems(value));
  word('alignSelf', ALIGNS, (value) => node.setAlignSelf(value));
  word('justifyContent', JUSTIFIES, (value) => node.setJustifyContent(value));
  word('overflow', OVERFLOWS, (value) => node.setOverflow(value));
  if (style['flexWrap'] === 'wrap') node.setFlexWrap(Wrap.Wrap);
  if (style['position'] === 'absolute') node.setPositionType(PositionType.Absolute);
  if (style['display'] === 'none') node.setDisplay(Display.None);
  for (const [side, edge] of EDGES) {
    length(`padding${side}`, (value) => node.setPadding(edge, value));
    length(`margin${side}`, (value) => node.setMargin(edge, value));
    number(`border${side}Width`, (value) => node.setBorder(edge, value));
    if (side) length(side.toLowerCase(), (value) => node.setPosition(edge, value));
  }
  if (element.hasAttribute('data-text')) {
    const whole = (element.textContent ?? '').length * LETTER;
    node.setMeasureFunc((room, mode) => {
      const width = mode === MeasureMode.Undefined ? whole : Math.min(whole, room);
      const lines = Math.ceil(whole / Math.max(LETTER, width)) || 1;
      return { width, height: LINE * lines };
    });
  } else {
    for (const [index, child] of [...element.children].entries())
      node.insertChild(build(child, nodes), index);
  }
  return node;
}

/** Where a phone of this size puts every view of the page. */
export function layOut(page: Element, { width, height }: Bounds): Map<Element, Bounds> {
  const nodes = new Map<Element, YogaNode>();
  const root = Yoga.Node.create(config);
  root.setWidth(width);
  root.setHeight(height);
  for (const [index, child] of [...page.children].entries())
    root.insertChild(build(child, nodes), index);
  root.calculateLayout(undefined, undefined, Direction.LTR);
  const bounds = new Map(
    [...nodes].map(([element, node]) => [
      element,
      { width: node.getComputedWidth(), height: node.getComputedHeight() },
    ]),
  );
  root.freeRecursive();
  return bounds;
}
