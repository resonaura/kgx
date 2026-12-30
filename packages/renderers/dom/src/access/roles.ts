/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AccessStates } from '@kgx/host';

const TAGS: Readonly<Record<string, string>> = {
  A: 'link',
  ARTICLE: 'article',
  ASIDE: 'complementary',
  BUTTON: 'button',
  DIALOG: 'dialog',
  FOOTER: 'contentinfo',
  FORM: 'form',
  HEADER: 'banner',
  HR: 'separator',
  IMG: 'img',
  LI: 'listitem',
  MAIN: 'main',
  NAV: 'navigation',
  OL: 'list',
  PROGRESS: 'progressbar',
  SELECT: 'combobox',
  SUMMARY: 'button',
  TABLE: 'table',
  TD: 'cell',
  TEXTAREA: 'textbox',
  TH: 'columnheader',
  TR: 'row',
  UL: 'list',
  VIDEO: 'video',
};
const FIELDS: Readonly<Record<string, string>> = {
  button: 'button',
  checkbox: 'checkbox',
  color: 'colorwell',
  file: 'button',
  image: 'button',
  number: 'spinbutton',
  radio: 'radio',
  range: 'slider',
  reset: 'button',
  search: 'searchbox',
  submit: 'button',
};

/** The role that the program names, or that which the element has by itself. */
export function roleOf(element: Element): string | undefined {
  const named = element.getAttribute('role');
  if (named) return named === 'none' || named === 'presentation' ? undefined : named;
  if (element instanceof HTMLInputElement) return FIELDS[element.type] ?? 'textbox';
  if (/^H[1-6]$/.test(element.tagName)) return 'heading';
  // Only what says what it shows is a picture to a reader; the others are ornaments.
  if (element.tagName === 'IMG' && !element.getAttribute('alt')) return undefined;
  if (element.tagName === 'A' && !element.hasAttribute('href')) return undefined;
  return TAGS[element.tagName];
}

export function levelOf(element: Element): number | undefined {
  const level = Number(
    element.getAttribute('aria-level') ?? /^H([1-6])$/.exec(element.tagName)?.[1],
  );
  return level > 0 ? level : undefined;
}

export function labelOf(element: Element): string | undefined {
  const said = element.getAttribute('aria-label')?.trim();
  if (said) return said;
  const by = element.getAttribute('aria-labelledby');
  if (by) {
    const words = by
      .split(/\s+/)
      .map((id) => element.ownerDocument.getElementById(id)?.textContent?.trim())
      .filter(Boolean);
    if (words.length > 0) return words.join(' ');
  }
  if (
    (element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element instanceof HTMLSelectElement) &&
    element.labels?.length
  ) {
    const words = [...element.labels].map((label) => label.textContent?.trim()).filter(Boolean);
    if (words.length > 0) return words.join(' ');
  }
  const other =
    element.getAttribute('alt') ??
    element.getAttribute('title') ??
    element.getAttribute('placeholder');
  return other?.trim() || undefined;
}

export function valueOf(element: Element): string | undefined {
  if (element instanceof HTMLInputElement) {
    return /^(?:checkbox|radio|button|submit|reset|file|image|password)$/.test(element.type)
      ? undefined
      : element.value;
  }
  if (element instanceof HTMLTextAreaElement) return element.value;
  if (element instanceof HTMLSelectElement) return element.selectedOptions[0]?.text;
  return (
    element.getAttribute('aria-valuetext') ?? element.getAttribute('aria-valuenow') ?? undefined
  );
}

/** ARIA says `false` where something could be so but is not, which is worth a word too. */
function said(element: Element, name: string): boolean | undefined {
  const value = element.getAttribute(`aria-${name}`);
  return value === null || value === 'undefined' ? undefined : value !== 'false';
}

export function statesOf(element: Element): AccessStates {
  const field = element instanceof HTMLInputElement ? element : undefined;
  const writes = element instanceof HTMLTextAreaElement ? element : field;
  const checks = field?.type === 'checkbox' || field?.type === 'radio';
  const states: Record<keyof AccessStates, boolean | undefined> = {
    checked: checks ? field.checked : said(element, 'checked'),
    selected: said(element, 'selected') ?? said(element, 'current'),
    pressed: said(element, 'pressed'),
    expanded: said(element, 'expanded'),
    disabled: element.matches(':disabled') || said(element, 'disabled'),
    required: writes?.required || said(element, 'required'),
    invalid: said(element, 'invalid'),
    busy: said(element, 'busy'),
    modal: said(element, 'modal'),
    readOnly: writes?.readOnly || said(element, 'readonly'),
    secret: field?.type === 'password',
    opens: said(element, 'haspopup'),
  };
  const kept: Partial<Record<keyof AccessStates, boolean>> = {};
  for (const key of ['checked', 'selected', 'pressed', 'expanded'] as const) {
    const value = states[key];
    if (value !== undefined) kept[key] = value;
  }
  for (const key of [
    'disabled',
    'required',
    'invalid',
    'busy',
    'modal',
    'readOnly',
    'secret',
    'opens',
  ] as const) {
    if (states[key]) kept[key] = true;
  }
  return kept;
}
