/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Source } from './feed.js';

/** A camera as PipeWire has it. More than one program can look through it at once. */
export interface SharedCamera {
  /** What names it for as long as it is there. */
  readonly serial: string;
  /** `/dev/video0` */
  readonly device?: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  /** It sends its pictures as JPEG. */
  readonly packed: boolean;
  /** An exact mode advertised by fixed-rate V4L2 cameras. */
  readonly inputCaps?: string;
  /** Somebody looks through it now. */
  readonly runs: boolean;
}

type Fields = Readonly<Record<string, unknown>>;
const fields = (value: unknown): Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
const list = (value: unknown): readonly unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';

/** Larger pictures cost more than one sees of them. */
const WIDEST = 1920;

type Shape = Pick<SharedCamera, 'width' | 'height' | 'packed' | 'inputCaps'>;

/**
 * The largest size that is not too large. A format gives one, or the one it likes and others.
 * Plain pictures come before packed ones, which cost more to open.
 */
function shapeOf(params: Fields): Shape | null {
  const shapes = list(params.EnumFormat)
    .map((entry): Shape => {
      const format = fields(entry);
      const size = fields(format.size);
      const one = 'default' in size ? fields(size.default) : size;
      const packed = format.mediaSubtype === 'mjpg';
      const width = Number(one.width);
      const height = Number(one.height);
      const rate = fields(format.framerate);
      const pixel = text(format.format);
      const valid = [width, height, rate.num, rate.denom].every(
        (v) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0,
      );
      if (!packed && valid && /^[a-zA-Z0-9_]+$/.test(pixel))
        return {
          width,
          height,
          packed,
          inputCaps: `video/x-raw,format=${pixel},width=${width},height=${height},framerate=${String(rate.num)}/${String(rate.denom)}`,
        };
      return { width, height, packed };
    })
    .filter(({ width, height }) => width > 0 && height > 0)
    .toSorted(
      (a, b) => Number(a.packed) - Number(b.packed) || b.width * b.height - a.width * a.height,
    );
  return shapes.find(({ width }) => width <= WIDEST) ?? shapes.at(-1) ?? null;
}

/** The cameras in what `pw-dump` says. Those that the system makes itself are not among them. */
export function sharedCameras(dump: string): readonly SharedCamera[] {
  return list(JSON.parse(dump)).flatMap((item) => {
    const info = fields(fields(item).info);
    const props = fields(info.props);
    const shape = shapeOf(fields(info.params));
    const serial = text(props['object.serial']);
    if (props['media.class'] !== 'Video/Source' || !shape || serial === '') return [];
    if (text(props['node.name']).startsWith('yuzu_')) return [];
    const device = text(props['api.v4l2.path']);
    const name = text(props['node.description']).replace(/ \((?:V4L2|libcamera)\)$/i, '');
    return [
      { serial, name, ...shape, runs: info.state === 'running', ...(device ? { device } : {}) },
    ];
  });
}

/** Looks through a camera of PipeWire. `as` is how the stream names itself there. */
export function sharedSource(
  gstreamer: string,
  camera: Pick<SharedCamera, 'serial' | 'width' | 'height' | 'packed' | 'inputCaps'>,
  as: string,
  perSecond: number,
): Source {
  const { serial, width, height, packed } = camera;
  const caps = `video/x-raw,format=RGBA,width=${width},height=${height},framerate=${perSecond}/1`;
  return {
    command: gstreamer,
    args: [
      '-q',
      'pipewiresrc',
      `target-object=${serial}`,
      'do-timestamp=true',
      `stream-properties=props,node.name=${as},media.role=Camera`,
      ...(!packed && camera.inputCaps ? ['!', camera.inputCaps] : []),
      ...'! queue leaky=downstream max-size-buffers=2 !'.split(' '),
      ...(packed ? 'image/jpeg ! jpegdec !'.split(' ') : []),
      ...'videorate ! videoscale ! videoconvert !'.split(' '),
      caps,
      ...'! fdsink fd=1 sync=false'.split(' '),
    ],
    size: { width, height },
  };
}
