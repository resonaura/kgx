/**
 * Typed design tokens. A token tree is a nested record of groups and leaves. Leaves are IR values
 * (`ColorValue`, `LengthValue`, ...), primitives, arrays, or any object carrying a `kind`/`unit`
 * discriminator; everything else is a group. Token paths are inferred per theme, so several
 * independent custom themes can coexist without global module augmentation.
 */

export type TokenLeaf =
  | string
  | number
  | boolean
  | readonly unknown[]
  | { readonly kind: string }
  | { readonly unit: string };

export interface TokenTree {
  readonly [key: string]: TokenLeaf | TokenTree;
}

/** Dot paths to every leaf of a token tree, e.g. `'radius.card' | 'color.accent'`. */
export type TokenPath<T> = T extends TokenLeaf
  ? never
  : {
      [K in keyof T & string]: T[K] extends TokenLeaf ? K : `${K}.${TokenPath<T[K]>}`;
    }[keyof T & string];

/** The value type at a token path. */
export type TokenAt<T, P extends string> = P extends `${infer H}.${infer R}`
  ? H extends keyof T
    ? TokenAt<T[H], R>
    : never
  : P extends keyof T
    ? T[P]
    : never;

/** Deep-partial token patch used when extending a theme. */
export type TokenPatch<T> = T extends TokenLeaf
  ? T
  : { readonly [K in keyof T]?: TokenPatch<T[K]> };

/** Widens literal leaves (`4` → `number`) so overrides and reads are typed by kind, not by value. */
export type WidenTokens<T> = T extends number
  ? number
  : T extends string
    ? string
    : T extends boolean
      ? boolean
      : T extends TokenLeaf
        ? T
        : { readonly [K in keyof T]: WidenTokens<T[K]> };

/** Declares a token tree: group names are kept exactly, leaf types are widened. */
export function defineTokens<const T extends TokenTree>(tokens: T): WidenTokens<T>;
export function defineTokens(tokens: TokenTree): TokenTree {
  return deepFreeze(tokens);
}

export function isTokenGroup(value: unknown): value is TokenTree {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null) return false;
  return (
    typeof (value as { kind?: unknown }).kind !== 'string' &&
    typeof (value as { unit?: unknown }).unit !== 'string'
  );
}

/** Groups merge recursively; leaves (including arrays and IR values) replace atomically. */
export function mergeTokens(base: TokenTree, patch: TokenTree | undefined): TokenTree {
  if (!patch) return base;
  const out: Record<string, TokenLeaf | TokenTree> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const previous = out[key];
    out[key] = isTokenGroup(previous) && isTokenGroup(value) ? mergeTokens(previous, value) : value;
  }
  return out;
}

export function readToken(tokens: TokenTree, path: string): TokenLeaf | TokenTree | undefined {
  const parts = path.split('.');
  let group: TokenTree = tokens;
  for (const part of parts.slice(0, -1)) {
    const next: unknown = group[part];
    if (!isTokenGroup(next)) return undefined;
    group = next;
  }
  return group[parts[parts.length - 1] ?? ''];
}

export function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}
