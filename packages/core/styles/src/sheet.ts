import type { UiStyleSpec } from '@kazumigx/ir';

/**
 * Declares named static styles. Keys are preserved for autocomplete and every value is checked
 * against `UiStyleSpec`, including unknown nested properties. Styles are frozen so renderers can
 * intern them by identity.
 */
export function defineStyles<const K extends string>(styles: { readonly [P in K]: UiStyleSpec }): {
  readonly [P in K]: UiStyleSpec;
} {
  for (const value of Object.values<UiStyleSpec>(styles)) Object.freeze(value);
  return Object.freeze(styles);
}
