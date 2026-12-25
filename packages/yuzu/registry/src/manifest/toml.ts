/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export type TomlValue =
  string | number | boolean | readonly TomlValue[] | { readonly [key: string]: TomlValue };

type Table = Map<string, TomlValue | Table | Table[]>;

/** Where a manifest cannot be read, with the line. */
export class TomlError extends SyntaxError {
  override readonly name = 'TomlError';

  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`line ${line}: ${message}`);
  }
}

const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  '\\': '\\',
  b: '\b',
  t: '\t',
  n: '\n',
  f: '\f',
  r: '\r',
};
/** More levels of arrays than this are no manifest. */
const DEPTH = 8;

class Reader {
  private at = 0;

  constructor(private readonly text: string) {}

  read(): Table {
    const root: Table = new Map();
    const named = new Set<string>();
    let table = root;
    for (this.gap(); this.at < this.text.length; this.gap()) {
      if (this.text[this.at] === '[') table = this.header(root, named);
      else this.pair(table);
      this.endOfLine();
    }
    return root;
  }

  private fail(message: string): never {
    throw new TomlError(message, this.text.slice(0, this.at).split('\n').length);
  }

  private take(pattern: RegExp): string | undefined {
    const sticky = new RegExp(pattern, 'uy');
    sticky.lastIndex = this.at;
    const found = sticky.exec(this.text)?.[0];
    this.at += found?.length ?? 0;
    return found;
  }

  private expect(sign: string): void {
    if (!this.text.startsWith(sign, this.at)) this.fail(`"${sign}" is missing`);
    this.at += sign.length;
  }

  /** Spaces, empty lines and comments. */
  private gap(): void {
    this.take(/(?:[ \t]|\r?\n|#[^\n]*)*/);
  }

  private endOfLine(): void {
    this.take(/[ \t]*(?:#[^\n]*)?/);
    if (this.at < this.text.length && this.take(/\r?\n/) === undefined)
      this.fail('there is more in the line than one value');
  }

  private key(): string {
    const [sign] = this.text.slice(this.at, this.at + 1);
    if (sign === '"' || sign === "'") return this.string();
    const key = this.take(/[A-Za-z0-9_-]+/) ?? this.fail('a name is missing');
    if (this.text[this.at] === '.') this.fail('names with a dot are not read here');
    return key;
  }

  private header(root: Table, named: Set<string>): Table {
    this.expect('[');
    const many = this.take(/\[/) !== undefined;
    this.take(/[ \t]*/);
    const key = this.key();
    this.take(/[ \t]*/);
    this.expect(many ? ']]' : ']');
    const table: Table = new Map();
    const there = root.get(key);
    if (many && Array.isArray(there) && !named.has(key)) {
      // Only `[[key]]` makes lists of tables, and `named` holds all the rest.
      there.push(table);
      return table;
    }
    if (there !== undefined) this.fail(`"${key}" is there twice`);
    if (!many) named.add(key);
    root.set(key, many ? [table] : table);
    return table;
  }

  private pair(table: Table): void {
    const key = this.key();
    if (table.has(key)) this.fail(`"${key}" is there twice`);
    this.take(/[ \t]*/);
    this.expect('=');
    this.take(/[ \t]*/);
    table.set(key, this.value(0));
  }

  private value(depth: number): TomlValue {
    const sign = this.text[this.at];
    if (sign === '"' || sign === "'") return this.string();
    if (sign === '[') return this.list(depth);
    const word = this.take(/(?:true|false)(?![\w.+:-])/);
    if (word !== undefined) return word === 'true';
    const number = this.take(/[+-]?(?:0|[1-9]\d*)(?:\.\d+)?(?![\w.+:-])/);
    if (number !== undefined) return Number(number);
    return this.fail('here has to be a text in quotes, a number, true, false or a list');
  }

  private list(depth: number): readonly TomlValue[] {
    if (depth >= DEPTH) this.fail('the lists lie too deep in one another');
    this.expect('[');
    const items: TomlValue[] = [];
    for (this.gap(); this.text[this.at] !== ']'; this.gap()) {
      items.push(this.value(depth + 1));
      this.gap();
      if (this.take(/,/) === undefined) break;
    }
    this.gap();
    this.expect(']');
    return items;
  }

  private string(): string {
    if (this.text.startsWith('"""', this.at) || this.text.startsWith("'''", this.at))
      this.fail('texts over several lines are not read here');
    const plain = this.take(/'[^'\n\r]*'/);
    if (plain !== undefined) return plain.slice(1, -1);
    const quoted = this.take(/"(?:[^"\\\n\r]|\\.)*"/) ?? this.fail('a text does not end');
    return quoted
      .slice(1, -1)
      .replace(/\\(u[0-9A-Fa-f]{4}|U[0-9A-Fa-f]{8}|.)/gu, (_, code: string) => {
        if (code.length > 1) return this.letter(Number.parseInt(code.slice(1), 16));
        return ESCAPES[code] ?? this.fail(`"\\${code}" means nothing`);
      });
  }

  private letter(code: number): string {
    if (code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) this.fail('there is no such letter');
    return String.fromCodePoint(code);
  }
}

/** Own keys only and no prototype, so a key such as `__proto__` is a key like any other. */
function plain(value: TomlValue | Table | Table[]): TomlValue {
  if (value instanceof Map) {
    const out: Record<string, TomlValue> = Object.create(null);
    for (const [key, item] of value) out[key] = plain(item);
    return out;
  }
  return Array.isArray(value) ? value.map(plain) : value;
}

/**
 * Reads the part of TOML that a manifest is written in: texts, numbers, lists, `[table]` and
 * `[[list of tables]]`. What it does not read is an error and never a guess.
 */
export function parseToml(text: string): Readonly<Record<string, TomlValue>> {
  const table = new Reader(text.replace(/^\uFEFF/, '')).read();
  return Object.fromEntries([...table].map(([key, value]) => [key, plain(value)]));
}
