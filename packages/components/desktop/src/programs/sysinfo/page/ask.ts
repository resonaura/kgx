/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/* Browsers differ in what they have: all is looked for, and nothing is taken for granted. */

export const isObject = (value: unknown): value is object =>
  (typeof value === 'object' && value !== null) || typeof value === 'function';

/** Follows names into a thing; nothing where one of them is not there. */
export const part = (of: unknown, ...names: readonly string[]): unknown => {
  let found = of;
  for (const name of names) {
    if (!isObject(found)) return undefined;
    found = Reflect.get(found, name);
  }
  return found;
};
export const textAt = (of: unknown, ...names: readonly string[]): string | undefined => {
  const found = part(of, ...names);
  return typeof found === 'string' && found !== '' ? found : undefined;
};
export const numberAt = (of: unknown, ...names: readonly string[]): number | undefined => {
  const found = part(of, ...names);
  return typeof found === 'number' && Number.isFinite(found) ? found : undefined;
};
export const flagAt = (of: unknown, ...names: readonly string[]): boolean | undefined => {
  const found = part(of, ...names);
  return typeof found === 'boolean' ? found : undefined;
};
export const listAt = (of: unknown, ...names: readonly string[]): readonly unknown[] => {
  const found = part(of, ...names);
  return Array.isArray(found) ? found : [];
};
/** Calls what may not be there. What refuses has nothing to tell. */
export async function call(of: unknown, name: string, ...given: unknown[]): Promise<unknown> {
  const found = part(of, name);
  if (typeof found !== 'function') return undefined;
  try {
    return await Reflect.apply(found, of, given);
  } catch {
    return undefined;
  }
}
