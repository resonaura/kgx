/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Lightweight, XXE-safe XML parser and serializer for `.docx` (OOXML) and `.odt` (ODF).
 * Ignores DTD / ENTITY declarations so untrusted documents cannot trigger entity expansion.
 */

export interface XmlElement {
  readonly kind: 'element';
  readonly tag: string;
  readonly local: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: readonly XmlNode[];
}

export interface XmlText {
  readonly kind: 'text';
  readonly value: string;
}

export type XmlNode = XmlElement | XmlText;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  ndash: '–',
  mdash: '—',
  laquo: '«',
  raquo: '»',
  copy: '©',
  reg: '®',
  trade: '™',
  hellip: '…',
};

export function decodeXmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      const code = Number.parseInt(body.slice(2), 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    if (body.startsWith('#')) {
      const code = Number.parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return NAMED_ENTITIES[body] ?? whole;
  });
}

export function escapeXml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function localName(tag: string): string {
  const colon = tag.indexOf(':');
  return colon >= 0 ? tag.slice(colon + 1) : tag;
}

function parseAttributes(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRe = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match = attrRe.exec(raw);
  while (match) {
    const key = match[1]!;
    const val = decodeXmlEntities(match[2] ?? match[3] ?? '');
    attrs[key] = val;
    const local = localName(key);
    if (!(local in attrs)) attrs[local] = val;
    match = attrRe.exec(raw);
  }
  return attrs;
}

/** Parses an XML document into its root element. Returns `null` if no element exists. */
export function parseXml(source: string): XmlElement | null {
  const root: { tag: string; local: string; attrs: Record<string, string>; children: XmlNode[] } = {
    tag: '#root',
    local: '#root',
    attrs: {},
    children: [],
  };
  const stack = [root];
  const len = source.length;
  let i = 0;

  while (i < len) {
    const lt = source.indexOf('<', i);
    if (lt < 0) {
      if (i < len) {
        stack.at(-1)?.children.push({ kind: 'text', value: decodeXmlEntities(source.slice(i)) });
      }
      break;
    }
    if (lt > i) {
      stack.at(-1)?.children.push({ kind: 'text', value: decodeXmlEntities(source.slice(i, lt)) });
    }
    // Comment
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      i = end < 0 ? len : end + 3;
      continue;
    }
    // CDATA
    if (source.startsWith('<![CDATA[', lt)) {
      const end = source.indexOf(']]>', lt + 9);
      const data = end < 0 ? source.slice(lt + 9) : source.slice(lt + 9, end);
      stack.at(-1)?.children.push({ kind: 'text', value: data });
      i = end < 0 ? len : end + 3;
      continue;
    }
    // Processing instruction <?...?>
    if (source.startsWith('<?', lt)) {
      const end = source.indexOf('?>', lt + 2);
      i = end < 0 ? len : end + 2;
      continue;
    }
    // DOCTYPE / declaration (safely skipped without entity expansion)
    if (source.startsWith('<!', lt)) {
      let depth = 1;
      let p = lt + 2;
      while (p < len && depth > 0) {
        if (source[p] === '<') depth += 1;
        else if (source[p] === '>') depth -= 1;
        p += 1;
      }
      i = p;
      continue;
    }
    // Find tag end respecting quoted attributes
    let p = lt + 1;
    let quote: string | null = null;
    while (p < len) {
      const ch = source[p]!;
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      p += 1;
    }
    if (p >= len) break;
    const inside = source.slice(lt + 1, p).trim();
    i = p + 1;

    if (inside.startsWith('/')) {
      const closing = inside.slice(1).trim();
      for (let s = stack.length - 1; s >= 1; s -= 1) {
        if (stack[s]!.tag === closing || stack[s]!.local === localName(closing)) {
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const selfClosing = inside.endsWith('/');
    const body = selfClosing ? inside.slice(0, -1).trim() : inside;
    const space = body.search(/\s/);
    const tag = space < 0 ? body : body.slice(0, space);
    const attrText = space < 0 ? '' : body.slice(space + 1);
    const el = {
      kind: 'element' as const,
      tag,
      local: localName(tag),
      attrs: parseAttributes(attrText),
      children: [] as XmlNode[],
    };
    stack.at(-1)?.children.push(el);
    if (!selfClosing) stack.push(el);
  }

  for (const child of root.children) {
    if (child.kind === 'element') return child;
  }
  return null;
}

export function xmlChildren(el: XmlElement, local?: string): readonly XmlElement[] {
  return el.children.filter(
    (node): node is XmlElement =>
      node.kind === 'element' &&
      (local === undefined || node.local === local || node.tag === local),
  );
}

export function xmlFirst(el: XmlElement, local: string): XmlElement | undefined {
  return xmlChildren(el, local)[0];
}

export function xmlDescendants(el: XmlElement, local: string): readonly XmlElement[] {
  const out: XmlElement[] = [];
  const visit = (node: XmlElement): void => {
    for (const child of node.children) {
      if (child.kind !== 'element') continue;
      if (child.local === local || child.tag === local) out.push(child);
      visit(child);
    }
  };
  visit(el);
  return out;
}

export function xmlText(el: XmlElement): string {
  let out = '';
  for (const child of el.children) {
    if (child.kind === 'text') out += child.value;
    else out += xmlText(child);
  }
  return out;
}
