/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface Element {
  readonly tag: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly children: Node[];
}
export type Node = string | Element;

const NAMES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  shy: '\u00ad',
  zwnj: '\u200c',
  zwj: '\u200d',
  ensp: '\u2002',
  emsp: '\u2003',
  thinsp: '\u2009',
  ndash: '–',
  mdash: '—',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  lsaquo: '‹',
  rsaquo: '›',
  hellip: '…',
  bull: '•',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  plusmn: '±',
  times: '×',
  divide: '÷',
  frac12: '½',
  frac14: '¼',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  dagger: '†',
  larr: '←',
  uarr: '↑',
  rarr: '→',
  darr: '↓',
  hearts: '♥',
  check: '✓',
  star: '☆',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  aring: 'å',
  aelig: 'æ',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  oslash: 'ø',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  yacute: 'ý',
  szlig: 'ß',
  yuml: 'ÿ',
  iexcl: '¡',
  iquest: '¿',
  Auml: 'Ä',
  Ouml: 'Ö',
  Uuml: 'Ü',
  Eacute: 'É',
  Agrave: 'À',
  Ccedil: 'Ç',
  Ntilde: 'Ñ',
};

export const readSigns = (text: string): string =>
  text.replaceAll(/&(#x[\da-f]{1,6}|#\d{1,7}|[a-z][a-z\d]{1,7});?/gi, (all, name: string) => {
    if (!name.startsWith('#')) return NAMES[name] ?? NAMES[name.toLowerCase()] ?? all;
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000)
      ? String.fromCodePoint(code)
      : '';
  });

const EMPTY = new Set(
  'area base br col embed hr img input link meta param source track wbr'.split(' '),
);
/** Their text is no text of the page. */
const RAW = new Set(['script', 'style', 'title', 'textarea', 'noscript', 'xmp']);
/** What an opening tag ends when it was left open. */
const ENDS: Readonly<Record<string, readonly string[]>> = {
  li: ['li'],
  dt: ['dt', 'dd'],
  dd: ['dt', 'dd'],
  tr: ['td', 'th', 'tr'],
  td: ['td', 'th'],
  th: ['td', 'th'],
  tbody: ['td', 'th', 'tr', 'tbody', 'thead'],
  tfoot: ['td', 'th', 'tr', 'tbody', 'thead'],
  option: ['option'],
};
const BLOCKS = new Set(
  'address article aside blockquote center div dl fieldset footer form h1 h2 h3 h4 h5 h6 header hr main nav ol p pre section table ul'.split(
    ' ',
  ),
);
/** An open tag is not looked for beyond these. */
const WALLS = new Set(['table', 'ul', 'ol', 'dl', 'body', 'html']);

/** So deep and so long at most: a letter may be made to stop who reads it. */
const DEEP = 220;
const MOST = 60_000;

const ATTRIBUTE = /([^\s=>"'/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
function readAttributes(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [, name = '', double, single, bare] of source.matchAll(ATTRIBUTE))
    out[name.toLowerCase()] ??= readSigns(double ?? single ?? bare ?? '');
  return out;
}

/** Reads any HTML, however it is written. Nothing of it is ever run. */
export function readHtml(source: string): Element {
  const root: Element = { tag: '', attributes: {}, children: [] };
  const open: Element[] = [root];
  let count = 0;
  let low: string | undefined;
  let at = 0;
  const top = (): Element => open.at(-1) ?? root;
  const put = (node: Node): void => {
    count += 1;
    top().children.push(node);
  };
  const close = (tags: readonly string[], walls = true): void => {
    for (let index = open.length - 1; index > 0; index -= 1) {
      const { tag } = open[index]!;
      if (tags.includes(tag)) {
        open.length = index;
        return;
      }
      if (walls && WALLS.has(tag)) return;
    }
  };
  while (at < source.length && count < MOST) {
    const next = source.indexOf('<', at);
    if (next < 0) {
      put(readSigns(source.slice(at)));
      break;
    }
    if (next > at) put(readSigns(source.slice(at, next)));
    if (source.startsWith('<!--', next)) {
      const end = source.indexOf('-->', next + 4);
      at = end < 0 ? source.length : end + 3;
      continue;
    }
    const found = /^<(\/?)([a-z][a-z\d:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/i.exec(
      source.slice(next, next + 20_000),
    );
    if (!found) {
      const end = /^<[!?/]/.test(source.slice(next, next + 2)) ? source.indexOf('>', next) : -1;
      if (end < 0) put('<');
      at = end < 0 ? next + 1 : end + 1;
      continue;
    }
    const [all, slash, name = '', rest = ''] = found;
    const tag = name.toLowerCase();
    at = next + all.length;
    if (slash === '/') {
      if (tag === 'p' && !open.some((one) => one.tag === 'p'))
        put({ tag, attributes: {}, children: [] });
      else close([tag], !WALLS.has(tag));
      continue;
    }
    const ends = ENDS[tag];
    if (ends) for (const end of ends) close([end]);
    if (BLOCKS.has(tag)) close(['p']);
    const element: Element = { tag, attributes: readAttributes(rest), children: [] };
    put(element);
    if (EMPTY.has(tag) || (rest.endsWith('/') && tag.includes(':'))) continue;
    if (RAW.has(tag)) {
      low ??= source.toLowerCase();
      const end = low.indexOf(`</${tag}`, at);
      element.children.push(source.slice(at, end < 0 ? undefined : end));
      const after = end < 0 ? -1 : source.indexOf('>', end);
      at = after < 0 ? source.length : after + 1;
    } else if (open.length < DEEP) open.push(element);
  }
  return root;
}

export function* elementsOf(node: Element): Generator<Element> {
  for (const child of node.children)
    if (typeof child !== 'string') {
      yield child;
      yield* elementsOf(child);
    }
}
