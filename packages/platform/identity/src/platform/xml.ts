/* SPDX-License-Identifier: Apache-2.0. */

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Values a property list holds. */
export type PlistValue =
  | string
  | number
  | boolean
  | readonly PlistValue[]
  | { readonly [key: string]: PlistValue | undefined };

function plistValue(value: PlistValue, indent: string): string {
  if (typeof value === 'string') return `${indent}<string>${escapeXml(value)}</string>`;
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? `${indent}<integer>${value}</integer>`
      : `${indent}<real>${value}</real>`;
  }
  if (typeof value === 'boolean') return `${indent}<${value}/>`;
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (!value.length) return `${indent}<array/>`;
    return [
      `${indent}<array>`,
      ...value.map((item: PlistValue) => plistValue(item, inner)),
      `${indent}</array>`,
    ].join('\n');
  }
  const entries = Object.entries(value).filter(
    (entry): entry is [string, PlistValue] => entry[1] !== undefined,
  );
  if (!entries.length) return `${indent}<dict/>`;
  return [
    `${indent}<dict>`,
    ...entries.flatMap(([key, item]) => [
      `${inner}<key>${escapeXml(key)}</key>`,
      plistValue(item, inner),
    ]),
    `${indent}</dict>`,
  ].join('\n');
}

/** An XML property list, as `Info.plist` files are written. */
export function plist(root: { readonly [key: string]: PlistValue | undefined }): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    plistValue(root, ''),
    '</plist>',
    '',
  ].join('\n');
}
