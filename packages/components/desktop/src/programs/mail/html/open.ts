/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { rgba, type ColorValue } from '@kgx/ir';
import type { Color } from '../html/css.js';
import { readAddresses } from '../library/people.js';
import type { Address } from '../library/types.js';

/** What a `mailto:` link asks for. */
export function ask(url: string): {
  readonly to: readonly Address[];
  readonly subject: string;
  readonly body: string;
} {
  const [, address = '', rest = ''] = /^mailto:([^?]*)\??(.*)$/is.exec(url) ?? [];
  const plain = (text: string): string => {
    try {
      return decodeURIComponent(text);
    } catch {
      return text;
    }
  };
  const fields = new Map(
    rest.split('&').map((one) => {
      const [key = '', value = ''] = one.split('=');
      return [key.toLowerCase(), plain(value)];
    }),
  );
  return {
    to: readAddresses([plain(address), fields.get('to') ?? ''].join(',')),
    subject: fields.get('subject') ?? '',
    body: (fields.get('body') ?? '').replaceAll('\r\n', '\n'),
  };
}

/** Letters with colours of their own lie on white, or on what they bring, also in a dark window. */
export const paperColor = (color: Color | null): ColorValue =>
  color ? rgba(color.r, color.g, color.b, color.a) : rgba(255, 255, 255);
