/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readColor, readLength, readSheet, styleOf, type Sheet, type Style } from './css.js';
import {
  type Look,
  type Inline,
  type Edge,
  type Frame,
  type Part,
  type Cell,
  type Paper,
  PLAIN_LOOK,
  SKIPPED,
  HEADINGS,
  BLOCKS,
  widthOf,
  frameOf,
  isBare,
  alignOf,
  isHidden,
  type Around,
  lookOf,
  lineOf,
  spaced,
  trimmed,
  linked,
} from './look.js';
import { elementsOf, readHtml, type Element } from './parse.js';

export type * from './look.js';

/** Makes of HTML the few kinds of things that a window draws. */
class Builder {
  private readonly out: Part[] = [];
  private line: Inline[] = [];
  private around: Around;

  constructor(
    private readonly sheet: Sheet,
    around: Around,
    private readonly remote: Set<string>,
    private readonly seen: { trackers: number; colored: boolean },
  ) {
    this.around = around;
  }

  private inside(around: Around): Builder {
    return new Builder(this.sheet, around, this.remote, this.seen);
  }

  /** Ends the paragraph that is being filled. */
  private end(space: readonly [number, number] = [0, 0]): void {
    const { align, line, pre } = this.around;
    const inlines = pre ? this.line : trimmed(this.line);
    this.line = [];
    if (inlines.length === 0) return;
    this.out.push({ kind: 'text', inlines, align, space, line, pre });
  }

  finish(): readonly Part[] {
    this.end();
    return this.out;
  }

  text(source: string): void {
    const { look, pre } = this.around;
    const text = pre ? source : source.replaceAll(/[ \t\r\n\f]+/g, ' ');
    if (text === '') return;
    const last = this.line.at(-1);
    if (!pre && text === ' ' && (last === undefined || last.kind === 'break')) return;
    if (!pre) return void this.line.push(...linked(text, look));
    text.split('\n').forEach((one, at) => {
      if (at > 0) this.line.push({ kind: 'break' });
      if (one !== '') this.line.push(...linked(one, look));
    });
  }

  all(element: Element): void {
    const before = this.around;
    this.around = { ...before, above: [...before.above, element] };
    for (const child of element.children)
      if (typeof child === 'string') this.text(child);
      else this.element(child);
    this.around = before;
  }

  private picture({ attributes }: Element, style: Style): void {
    const src = attributes.src?.trim() ?? '';
    if (/^https?:/i.test(src)) this.remote.add(src);
    else if (!/^(?:cid:|data:image\/)/i.test(src)) return;
    const size = (key: 'width' | 'height'): number | null => {
      const found = widthOf(style[key] ?? attributes[key]);
      return typeof found === 'number' ? found : null;
    };
    this.line.push({
      kind: 'picture',
      src,
      alt: attributes.alt?.trim() ?? '',
      width: size('width') ?? readLength(style['max-width']),
      height: size('height'),
      link: this.around.look.link,
    });
  }

  element(element: Element): void {
    const { tag, attributes } = element;
    if (SKIPPED.has(tag)) return;
    const style = styleOf(this.sheet, element, this.around.above);
    if (isHidden(style, attributes, tag)) {
      if (tag === 'img') this.seen.trackers += 1;
      return;
    }
    if (tag === 'br') return void this.line.push({ kind: 'break' });
    if (tag === 'img') return this.picture(element, style);
    if (tag === 'hr') {
      this.end();
      this.out.push({ kind: 'rule', color: readColor(style['border-color'] ?? style.color) });
      return;
    }
    const before = this.around;
    const look = lookOf(tag, style, attributes, before.look);
    if (look.color !== before.look.color) this.seen.colored = true;
    if (tag === 'a' && /inline-block|block/.test(style.display ?? '')) {
      const frame = frameOf(style, attributes, look.size);
      if (frame.behind || frame.edges.some(Boolean)) return this.button(element, look, frame);
    }
    if (!BLOCKS.has(tag) && style.display !== 'block') {
      this.around = { ...before, look };
      this.all(element);
      this.around = before;
      return;
    }
    this.end();
    this.block(element, style, {
      look,
      above: before.above,
      align: tag === 'center' ? 'center' : alignOf(style, attributes, before.align),
      line: lineOf(style['line-height'], look.size) ?? before.line,
      pre: tag === 'pre' || (style['white-space']?.startsWith('pre') ?? before.pre),
    });
  }

  private button(element: Element, look: Look, frame: Frame): void {
    const inner = this.inside({
      ...this.around,
      look: { ...look, behind: null, underline: false },
    });
    inner.all(element);
    const runs = inner
      .finish()
      .flatMap((part) => (part.kind === 'text' ? part.inlines : []))
      .filter((one) => one.kind === 'run');
    if (runs.length > 0) this.line.push({ kind: 'button', runs, link: look.link, frame });
    if (frame.behind) this.seen.colored = true;
  }

  private block(element: Element, style: Style, around: Around): void {
    const { tag, attributes } = element;
    const em = around.look.size;
    if (tag === 'table') return this.table(element, style, around);
    if (tag === 'ul' || tag === 'ol') return this.list(element, around);
    const inner = this.inside(around);
    inner.all(element);
    const parts = inner.finish();
    if (parts.length === 0) return;
    if (tag === 'blockquote' && !style['margin-left']?.startsWith('0')) {
      this.out.push({ kind: 'quote', parts });
      return;
    }
    const usual = tag === 'p' ? 1 : HEADINGS[tag] === undefined ? 0 : 0.7;
    const gap = (side: 'top' | 'bottom'): number =>
      Math.max(0, Math.min(80, readLength(style[`margin-${side}`], em) ?? usual * em));
    const space = [gap('top'), gap('bottom')] as const;
    const frame = frameOf(style, tag === 'body' ? {} : attributes, em);
    if (tag === 'body' || tag === 'html') this.out.push(...parts);
    else if (isBare(frame)) {
      if (space[0] + space[1] === 0) this.out.push(...parts);
      else this.out.push(...spaced(parts, space));
    } else {
      if (frame.behind) this.seen.colored = true;
      const middle = style['margin-left'] === 'auto' || style['margin-right'] === 'auto';
      this.out.push({ kind: 'box', frame, parts, align: middle ? 'center' : around.align, space });
    }
  }

  private list(element: Element, around: Around): void {
    let number = Number(element.attributes.start) || 1;
    for (const child of element.children) {
      if (typeof child === 'string') continue;
      const inner = this.inside({ ...around, above: [...around.above, element] });
      if (child.tag !== 'li') {
        inner.element(child);
        this.out.push(...inner.finish());
        continue;
      }
      inner.element({ ...child, tag: 'div' });
      const parts = inner.finish();
      const sign = element.tag === 'ol' ? `${number}.` : '•';
      number += 1;
      if (parts.length > 0) this.out.push({ kind: 'item', sign, parts });
    }
  }

  private table(element: Element, style: Style, around: Around): void {
    const rows: (readonly [row: Element, above: readonly Element[]])[] = [];
    const gather = (from: Element, above: readonly Element[]): void => {
      for (const child of from.children) {
        if (typeof child === 'string') continue;
        if (child.tag === 'tr') rows.push([child, [...above, from]]);
        else if (/^t(?:head|body|foot)$/.test(child.tag)) gather(child, [...above, from]);
      }
    };
    gather(element, around.above);
    const pad = readLength(element.attributes.cellpadding) ?? 0;
    const lines = Number(element.attributes.border) > 0;
    const parts: Part[] = [];
    for (const [row, above] of rows) {
      const rowStyle = styleOf(this.sheet, row, above);
      if (isHidden(rowStyle, row.attributes, 'tr')) continue;
      const rowLook = lookOf('tr', rowStyle, row.attributes, around.look);
      const cells = row.children.flatMap((cell): readonly Cell[] => {
        if (typeof cell === 'string' || (cell.tag !== 'td' && cell.tag !== 'th')) return [];
        const own = styleOf(this.sheet, cell, [...above, row]);
        if (isHidden(own, cell.attributes, cell.tag)) return [];
        const look = lookOf(cell.tag, own, cell.attributes, rowLook);
        const align = alignOf(own, cell.attributes, alignOf(rowStyle, row.attributes, 'left'));
        const inner = this.inside({
          ...around,
          look,
          align,
          line: lineOf(own['line-height'], look.size) ?? around.line,
          above: [...above, row],
        });
        inner.all(cell);
        const framed = frameOf(own, cell.attributes, look.size);
        const behind =
          framed.behind ?? readColor(rowStyle['background-color'] ?? row.attributes.bgcolor);
        if (behind) this.seen.colored = true;
        const edge: Edge = { width: 1, color: null };
        const upright = own['vertical-align'] ?? cell.attributes.valign ?? row.attributes.valign;
        return [
          {
            frame: {
              ...framed,
              behind,
              padding:
                pad > 0 && own['padding-top'] === undefined ? [pad, pad, pad, pad] : framed.padding,
              edges: lines && !framed.edges.some(Boolean) ? [edge, edge, edge, edge] : framed.edges,
            },
            parts: inner.finish(),
            align,
            upright: upright === 'top' ? 'start' : upright === 'bottom' ? 'end' : 'center',
          },
        ];
      });
      const [only] = cells;
      if (cells.length > 1) parts.push({ kind: 'row', cells });
      else if (only) {
        const frame: Frame = { ...only.frame, width: null };
        if (isBare(frame)) parts.push(...only.parts);
        else
          parts.push({ kind: 'box', frame, parts: only.parts, align: only.align, space: [0, 0] });
      }
    }
    if (parts.length === 0) return;
    const frame = frameOf(style, element.attributes, around.look.size);
    if (frame.behind) this.seen.colored = true;
    const middle =
      element.attributes.align === 'center' ||
      style['margin-left'] === 'auto' ||
      around.align === 'center';
    if (isBare(frame) || (frame.width === '100%' && isBare({ ...frame, width: null })))
      this.out.push(...parts);
    else
      this.out.push({
        kind: 'box',
        frame,
        parts,
        align: middle ? 'center' : 'left',
        space: [0, 0],
      });
  }
}

export function paperOf(html: string): Paper {
  const root = readHtml(html);
  const all = [...elementsOf(root)];
  const sheet = readSheet(
    all
      .filter(({ tag }) => tag === 'style')
      .map(({ children }) => children.join(''))
      .join('\n'),
  );
  const body = all.find(({ tag }) => tag === 'body');
  const bodyStyle = body ? styleOf(sheet, body, []) : {};
  const behind = readColor(bodyStyle['background-color'] ?? body?.attributes.bgcolor);
  const remote = new Set<string>();
  const seen = { trackers: 0, colored: false };
  const around: Around = { look: PLAIN_LOOK, align: 'left', line: 1.45, pre: false, above: [] };
  const builder = new Builder(sheet, around, remote, seen);
  builder.all(root);
  return {
    parts: builder.finish(),
    own: seen.colored || behind !== null,
    behind: behind && behind.a > 0 ? behind : null,
    remote: [...remote],
    trackers: seen.trackers,
  };
}
