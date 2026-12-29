/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** The service of every device that says which of its services is where. */
export const SDP_PORT = 1;

const SEARCH = 0x06;
const ANSWER = 0x07;
const PROTOCOLS = 0x0004;
const RFCOMM = 0x0003;
const MOST = 0xffff;

const uuidBytes = (uuid: string): readonly number[] =>
  [...uuid.replaceAll('-', '').matchAll(/../g)].map(([pair]) => Number.parseInt(pair, 16));

/** Asks where a service is: only the list of its protocols. */
export function searchFor(uuid: string, serial = 1, rest: readonly number[] = []): Uint8Array {
  const service = [0x35, 0x11, 0x1c, ...uuidBytes(uuid)];
  const wanted = [0x35, 0x03, 0x09, PROTOCOLS >> 8, PROTOCOLS & 0xff];
  const body = [...service, MOST >> 8, MOST & 0xff, ...wanted, rest.length, ...rest];
  return Uint8Array.from([
    SEARCH,
    serial >> 8,
    serial & 0xff,
    body.length >> 8,
    body.length & 0xff,
    ...body,
  ]);
}

type Element = number | readonly Element[] | null;

/** One value of the service: a number, a list, or something that is not needed here. */
function element(bytes: Uint8Array, at: number, depth = 0): readonly [Element, number] {
  const head = bytes[at];
  if (head === undefined || depth > 8) throw new RangeError('The answer ends too early');
  const type = head >> 3;
  const size = head & 7;
  let start = at + 1;
  let length = type === 0 ? 0 : 1 << size;
  if (size > 4) {
    const wide = 1 << (size - 5);
    length = 0;
    for (let index = 0; index < wide; index += 1)
      length = length * 256 + (bytes[start + index] ?? 0);
    start += wide;
  }
  const end = start + length;
  if (end > bytes.length) throw new RangeError('The answer ends too early');
  // A whole number, or the short name of a protocol.
  if ((type === 1 || type === 3) && length <= 4) {
    let value = 0;
    for (let index = start; index < end; index += 1) value = value * 256 + (bytes[index] ?? 0);
    return [value, end];
  }
  if (type !== 6 && type !== 7) return [null, end];
  const list: Element[] = [];
  for (let next = start; next < end;) {
    const [value, after] = element(bytes, next, depth + 1);
    list.push(value);
    next = after;
  }
  return [list, end];
}

export interface SearchPart {
  readonly bytes: Uint8Array;
  /** What to ask with for the rest, empty when this was all. */
  readonly rest: readonly number[];
}

export function searchPart(packet: Uint8Array): SearchPart | undefined {
  if (packet[0] !== ANSWER || packet.length < 8) return undefined;
  const count = ((packet[5] ?? 0) << 8) | (packet[6] ?? 0);
  const more = packet[7 + count];
  if (more === undefined || more > 16) return undefined;
  return {
    bytes: packet.slice(7, 7 + count),
    rest: Array.from(packet.subarray(8 + count, 8 + count + more)),
  };
}

/** The channel of RFCOMM in the answer, if the device has the service. */
export function channelIn(answer: Uint8Array): number | undefined {
  const find = (value: Element): number | undefined => {
    if (!Array.isArray(value)) return undefined;
    const [name, channel] = value;
    if (name === RFCOMM && typeof channel === 'number' && channel >= 1 && channel <= 30)
      return channel;
    for (const inner of value) {
      const found = find(inner);
      if (found !== undefined) return found;
    }
    return undefined;
  };
  try {
    return find(element(answer, 0)[0]);
  } catch {
    // What a device says is not to be trusted to be whole.
    return undefined;
  }
}
