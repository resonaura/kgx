/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** What a camera wrote about a photo. All of it may be left out. */
export interface Shot {
  readonly make?: string | undefined;
  readonly model?: string | undefined;
  readonly lens?: string | undefined;
  readonly software?: string | undefined;
  readonly artist?: string | undefined;
  readonly copyright?: string | undefined;
  /** As the camera had it: `2026-12-29T18:40:00`, without a zone. */
  readonly taken?: string | undefined;
  /** Seconds. */
  readonly exposure?: number | undefined;
  readonly aperture?: number | undefined;
  readonly iso?: number | undefined;
  /** Millimetres. */
  readonly focal?: number | undefined;
  readonly focal35?: number | undefined;
  /** Steps of light, as −0.7. */
  readonly bias?: number | undefined;
  readonly flash?: boolean | undefined;
  readonly place?: { readonly latitude: number; readonly longitude: number } | undefined;
  /** Metres above the sea. */
  readonly altitude?: number | undefined;
  /** What the camera was set to, where that makes another kind of photo. */
  readonly scene?: 'portrait' | 'panorama' | undefined;
}

type Field = string | readonly number[];

const EXIF_IFD = 0x8769;
const GPS_IFD = 0x8825;
/** Bytes of a value, by its type: from one byte to a double. */
const SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8] as const;
/** More than a camera writes: a longer list is a damaged file. */
const MOST = 512;

const startsWith = (bytes: Uint8Array, text: string, at = 0): boolean =>
  [...text].every((char, index) => bytes[at + index] === char.charCodeAt(0));

/** The notes themselves, which begin like a TIFF, out of a JPEG, a PNG, a WebP or a TIFF. */
function notesOf(bytes: Uint8Array): Uint8Array | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (startsWith(bytes, 'II*\0') || startsWith(bytes, 'MM\0*')) return bytes;
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
      const kind = bytes[at + 1];
      if (kind === 0xda) return null;
      const end = at + 2 + view.getUint16(at + 2);
      if (kind === 0xe1 && startsWith(bytes, 'Exif\0\0', at + 4))
        return bytes.subarray(at + 10, end);
      at = end;
    }
    return null;
  }
  const png = startsWith(bytes, 'PNG', 1);
  const webp = startsWith(bytes, 'RIFF') && startsWith(bytes, 'WEBP', 8);
  if (!png && !webp) return null;
  for (let at = png ? 8 : 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(png ? at : at + 4, webp);
    if (startsWith(bytes, png ? 'eXIf' : 'EXIF', png ? at + 4 : at)) {
      const data = bytes.subarray(at + 8, at + 8 + size);
      return startsWith(data, 'Exif\0\0') ? data.subarray(6) : data;
    }
    at += png ? size + 12 : 8 + size + (size % 2);
  }
  return null;
}

/** One list of notes, by their numbers. What leads out of the file is left out. */
function listAt(view: DataView, start: number, little: boolean): ReadonlyMap<number, Field> {
  const out = new Map<number, Field>();
  if (start < 8 || start + 2 > view.byteLength) return out;
  const count = Math.min(MOST, view.getUint16(start, little));
  for (let index = 0; index < count; index += 1) {
    const at = start + 2 + index * 12;
    if (at + 12 > view.byteLength) break;
    const type = view.getUint16(at + 2, little);
    const many = view.getUint32(at + 4, little);
    const size = SIZES[type] ?? 0;
    if (size === 0 || many === 0 || many > 65_536) continue;
    const from = size * many <= 4 ? at + 8 : view.getUint32(at + 8, little);
    if (from + size * many > view.byteLength) continue;
    if (type === 2) {
      const text = new Uint8Array(view.buffer, view.byteOffset + from, many);
      const end = text.indexOf(0);
      const said = new TextDecoder().decode(end < 0 ? text : text.subarray(0, end)).trim();
      if (said !== '') out.set(view.getUint16(at, little), said);
      continue;
    }
    const values: number[] = [];
    for (let one = 0; one < Math.min(many, 16); one += 1) {
      const place = from + one * size;
      if (type === 3) values.push(view.getUint16(place, little));
      else if (type === 4) values.push(view.getUint32(place, little));
      else if (type === 9) values.push(view.getInt32(place, little));
      else if (type === 5)
        values.push(view.getUint32(place, little) / view.getUint32(place + 4, little));
      else if (type === 10)
        values.push(view.getInt32(place, little) / view.getInt32(place + 4, little));
      else values.push(view.getUint8(place));
    }
    out.set(view.getUint16(at, little), values);
  }
  return out;
}

/** Degrees, minutes and seconds as one number, or nothing when they are none. */
function degrees(parts: Field | undefined, side: Field | undefined, limit: number) {
  if (parts === undefined || typeof parts === 'string') return undefined;
  const [whole = Number.NaN, minutes = 0, seconds = 0] = parts;
  const value = whole + minutes / 60 + seconds / 3600;
  if (!Number.isFinite(value) || value > limit) return undefined;
  // Seven digits are a centimetre; what comes after them is only the division.
  const rounded = Number(value.toFixed(7));
  return side === 'S' || side === 'W' ? -rounded : rounded;
}

/** Reads what a camera wrote into a photo. Null when there is nothing. */
export function shotOf(bytes: Uint8Array): Shot | null {
  const notes = notesOf(bytes);
  if (!notes || notes.length < 8) return null;
  const view = new DataView(notes.buffer, notes.byteOffset, notes.byteLength);
  const little = view.getUint16(0) === 0x4949;
  const main = listAt(view, view.getUint32(4, little), little);
  const part = (id: number): ReadonlyMap<number, Field> => {
    const at = main.get(id);
    return listAt(view, typeof at === 'object' ? (at[0] ?? 0) : 0, little);
  };
  const [camera, gps] = [part(EXIF_IFD), part(GPS_IFD)];
  const word = (from: ReadonlyMap<number, Field>, id: number): string | undefined => {
    const value = from.get(id);
    return typeof value === 'string' ? value : undefined;
  };
  const number = (from: ReadonlyMap<number, Field>, id: number): number | undefined => {
    const value = from.get(id);
    const first = typeof value === 'object' ? value[0] : undefined;
    return first !== undefined && Number.isFinite(first) ? first : undefined;
  };
  const positive = (id: number): number | undefined => {
    const value = number(camera, id);
    return value !== undefined && value > 0 ? value : undefined;
  };
  const when = word(camera, 0x9003) ?? word(camera, 0x9004) ?? word(main, 0x0132);
  const date = when && /^(\d{4}):(\d\d):(\d\d)[ T](\d\d:\d\d:\d\d)/.exec(when);
  const latitude = degrees(gps.get(2), gps.get(1), 90);
  const longitude = degrees(gps.get(4), gps.get(3), 180);
  const height = number(gps, 6);
  const flash = number(camera, 0x9209);
  // Phones say how they put a photo together where other cameras say that it was.
  const made = number(camera, 0xa401) ?? 0;
  const portrait = made === 7 || made === 8 || number(camera, 0xa406) === 2;
  const all: Shot = {
    make: word(main, 0x010f),
    model: word(main, 0x0110),
    lens: word(camera, 0xa434),
    software: word(main, 0x0131),
    artist: word(main, 0x013b),
    copyright: word(main, 0x8298),
    taken: date && date[1] !== '0000' ? `${date[1]}-${date[2]}-${date[3]}T${date[4]}` : undefined,
    exposure: positive(0x829a),
    aperture: positive(0x829d),
    iso: positive(0x8827),
    focal: positive(0x920a),
    focal35: positive(0xa405),
    bias: number(camera, 0x9204),
    flash: flash === undefined ? undefined : (flash & 1) === 1,
    place: latitude === undefined || longitude === undefined ? undefined : { latitude, longitude },
    altitude: height === undefined ? undefined : number(gps, 5) === 1 ? -height : height,
    scene: made === 6 ? 'panorama' : portrait ? 'portrait' : undefined,
  };
  return Object.values(all).some((value) => value !== undefined) ? all : null;
}

/** `1/250`, or `2.5` for a long one. */
export const exposureLabel = (seconds: number): string =>
  seconds >= 0.3 ? String(Number(seconds.toFixed(1))) : `1/${Math.round(1 / seconds)}`;
