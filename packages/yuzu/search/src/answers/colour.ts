/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface ColourForms {
  readonly hex: string;
  readonly rgb: string;
  readonly hsl: string;
  readonly oklch: string;
}

const HEX = /^#(?:([\da-f]{3})|([\da-f]{6}))$/i;
const RGB = /^rgb\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*\)$/i;
const HSL = /^hsl\(\s*(\d{1,3})(?:deg)?\s*[, ]\s*(\d{1,3})%?\s*[, ]\s*(\d{1,3})%?\s*\)$/i;

type Three = readonly [number, number, number];

function channelsOf(text: string): Three | null {
  const [, short, long] = HEX.exec(text) ?? [];
  const digits = long ?? (short ? [...short].map((digit) => digit + digit).join('') : undefined);
  if (digits !== undefined) {
    const value = Number.parseInt(digits, 16);
    return [value >> 16, (value >> 8) & 255, value & 255];
  }
  const rgb = RGB.exec(text);
  if (rgb) {
    const [r = 0, g = 0, b = 0] = rgb.slice(1).map(Number);
    return Math.max(r, g, b) < 256 ? [r, g, b] : null;
  }
  const hsl = HSL.exec(text);
  if (!hsl) return null;
  const [hue = 0, s = 0, l = 0] = hsl.slice(1).map(Number);
  if (hue > 360 || s > 100 || l > 100) return null;
  const reach = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (from: number): number => {
    const k = (from + hue / 30) % 12;
    return Math.round(255 * (l / 100 - reach * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [channel(0), channel(8), channel(4)];
}

function hslOf([red, green, blue]: Three): string {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const [high, low] = [Math.max(r, g, b), Math.min(r, g, b)];
  const spread = high - low;
  const light = (high + low) / 2;
  const s = spread === 0 ? 0 : spread / (1 - Math.abs(2 * light - 1));
  const turn =
    spread === 0
      ? 0
      : high === r
        ? ((g - b) / spread + 6) % 6
        : high === g
          ? (b - r) / spread + 2
          : (r - g) / spread + 4;
  const whole = (value: number): number => Math.round(value);
  return `hsl(${whole(turn * 60)}, ${whole(s * 100)}%, ${whole(light * 100)}%)`;
}

/** By the matrices that Björn Ottosson gave for Oklab. */
function oklchOf(channels: Three): string {
  const linear = channels.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  const [r = 0, g = 0, b = 0] = linear;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const light = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const c = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const chroma = Math.hypot(a, c);
  const hue = chroma < 0.0005 ? 0 : ((Math.atan2(c, a) * 180) / Math.PI + 360) % 360;
  return `oklch(${(light * 100).toFixed(1)}% ${chroma.toFixed(3)} ${hue.toFixed(1)})`;
}

/** The same colour in each way to write it; null where the text is none. */
export function colourOf(text: string): ColourForms | null {
  const channels = channelsOf(text.trim());
  if (!channels) return null;
  return {
    hex: `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`,
    rgb: `rgb(${channels.join(', ')})`,
    hsl: hslOf(channels),
    oklch: oklchOf(channels),
  };
}
