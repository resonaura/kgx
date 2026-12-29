/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FoundPrinter } from '@kgx/desktop/programs';

/** `\032` is a space there: signs are told by their numbers. */
function plain(text: string): string {
  const out: number[] = [];
  const bytes = Buffer.from(text);
  for (let at = 0; at < bytes.length; at += 1) {
    const byte = bytes[at] ?? 0;
    const number =
      byte === 92 ? /^\d{3}/.exec(bytes.toString('latin1', at + 1, at + 4))?.[0] : undefined;
    if (number !== undefined) {
      out.push(Number(number) & 255);
      at += 3;
    } else if (byte === 92 && at + 1 < bytes.length) {
      at += 1;
      out.push(bytes[at] ?? 0);
    } else out.push(byte);
  }
  return Buffer.from(out)
    .toString()
    .replace(/\p{Cc}/gu, '')
    .slice(0, 200);
}

/** Printers in what `avahi-browse -rptk` tells. Anybody in the network can say anything there. */
export function printersNear(lines: string): readonly FoundPrinter[] {
  const found = new Map<string, FoundPrinter>();
  for (const line of lines.split('\n')) {
    const [sign, , , name = '', kind, , host = '', , port = '', ...rest] = line.split(';');
    if (sign !== '=' || (kind !== '_ipp._tcp' && kind !== '_ipps._tcp')) continue;
    const facts = new Map(
      [...rest.join(';').matchAll(/"([^"=]+)=([^"]*)"/g)].map(([, key = '', value = '']) => [
        key.toLowerCase(),
        plain(value),
      ]),
    );
    const path = facts.get('rp') ?? 'ipp/print';
    if (!/^[\w.-]+$/.test(host) || !/^\d{1,5}$/.test(port) || !/^[\w./-]*$/.test(path)) continue;
    const scheme = kind === '_ipps._tcp' ? 'ipps' : 'ipp';
    const shown = plain(name);
    // One printer says both; the way with a cipher is the better one.
    if (found.has(shown) && scheme === 'ipp') continue;
    found.set(shown, {
      name: shown,
      model: facts.get('ty') ?? '',
      address: `${scheme}://${host}:${port}/${path}`,
    });
  }
  return [...found.values()];
}

/** What the service calls it: it takes no spaces and few signs. */
export function queueName(name: string, taken: ReadonlySet<string>): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/[^A-Za-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 80) || 'Printer';
  let free = base;
  for (let count = 2; taken.has(free); count += 1) free = `${base}_${count}`;
  return free;
}
