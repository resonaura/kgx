/* SPDX-License-Identifier: Apache-2.0. */
import * as React from 'react';
import {
  KgxColor,
  parseKgxColor,
  rgba,
  type ColorValue,
  type KgxColorChannel,
  type KgxColorSpace,
} from '@kgx/ir';

export type ColorChannel = KgxColorChannel | 'alpha';
export type ColorFormat = 'hex' | 'hexa' | 'rgb' | 'rgba' | 'hsl' | 'hsla' | 'hsb' | 'hsba' | 'css';
export type ColorInput = ColorModel | KgxColor | string;

export interface ChannelRange {
  readonly minValue: number;
  readonly maxValue: number;
  readonly step: number;
  readonly pageSize: number;
}

const CHANNEL_RANGES: Readonly<Record<ColorChannel, ChannelRange>> = {
  red: { minValue: 0, maxValue: 255, step: 1, pageSize: 16 },
  green: { minValue: 0, maxValue: 255, step: 1, pageSize: 16 },
  blue: { minValue: 0, maxValue: 255, step: 1, pageSize: 16 },
  hue: { minValue: 0, maxValue: 360, step: 1, pageSize: 15 },
  saturation: { minValue: 0, maxValue: 100, step: 1, pageSize: 10 },
  brightness: { minValue: 0, maxValue: 100, step: 1, pageSize: 10 },
  lightness: { minValue: 0, maxValue: 100, step: 1, pageSize: 10 },
  alpha: { minValue: 0, maxValue: 1, step: 0.01, pageSize: 0.1 },
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function hex2(n: number): string {
  return Math.round(clamp(n, 0, 255))
    .toString(16)
    .padStart(2, '0');
}

/** Alpha-aware immutable color value built on `@kgx/ir`'s `KgxColor`. */
export class ColorModel {
  readonly base: KgxColor;
  readonly alpha: number;

  constructor(base: KgxColor, alpha = 1) {
    this.base = base;
    this.alpha = Number(clamp(alpha, 0, 1).toFixed(3));
  }

  get space(): KgxColorSpace {
    return this.base.space;
  }

  toFormat(space: KgxColorSpace): ColorModel {
    return new ColorModel(this.base.toFormat(space), this.alpha);
  }

  getChannelValue(channel: ColorChannel): number {
    if (channel === 'alpha') return this.alpha;
    return this.base.getChannelValue(channel);
  }

  getChannelRange(channel: ColorChannel): ChannelRange {
    return CHANNEL_RANGES[channel];
  }

  withChannelValue(channel: ColorChannel, value: number): ColorModel {
    const range = CHANNEL_RANGES[channel];
    const next = clamp(value, range.minValue, range.maxValue);
    if (channel === 'alpha') return new ColorModel(this.base, next);
    return new ColorModel(this.base.withChannelValue(channel, next), this.alpha);
  }

  toIrColor(): ColorValue {
    const rgb = this.base.toFormat('rgb');
    return rgba(
      rgb.getChannelValue('red'),
      rgb.getChannelValue('green'),
      rgb.getChannelValue('blue'),
      this.alpha,
    );
  }

  toString(format: ColorFormat = 'hex'): string {
    const rgb = this.base.toFormat('rgb');
    const r = Math.round(rgb.getChannelValue('red'));
    const g = Math.round(rgb.getChannelValue('green'));
    const b = Math.round(rgb.getChannelValue('blue'));
    if (format === 'hex') return `#${hex2(r)}${hex2(g)}${hex2(b)}`.toUpperCase();
    if (format === 'hexa')
      return `#${hex2(r)}${hex2(g)}${hex2(b)}${hex2(this.alpha * 255)}`.toUpperCase();
    if (format === 'rgb') return `rgb(${r}, ${g}, ${b})`;
    if (format === 'rgba' || format === 'css') {
      return this.alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${this.alpha})` : `rgb(${r}, ${g}, ${b})`;
    }
    if (format === 'hsl' || format === 'hsla') {
      const hsl = this.base.toFormat('hsl');
      const h = Math.round(hsl.getChannelValue('hue'));
      const s = Math.round(hsl.getChannelValue('saturation'));
      const l = Math.round(hsl.getChannelValue('lightness'));
      return format === 'hsla' || this.alpha < 1
        ? `hsla(${h}, ${s}%, ${l}%, ${this.alpha})`
        : `hsl(${h}, ${s}%, ${l}%)`;
    }
    const hsb = this.base.toFormat('hsb');
    const h = Math.round(hsb.getChannelValue('hue'));
    const s = Math.round(hsb.getChannelValue('saturation'));
    const v = Math.round(hsb.getChannelValue('brightness'));
    return format === 'hsba' || this.alpha < 1
      ? `hsba(${h}, ${s}%, ${v}%, ${this.alpha})`
      : `hsb(${h}, ${s}%, ${v}%)`;
  }
}

export function parseColor(input: ColorInput): ColorModel {
  if (input instanceof ColorModel) return input;
  if (input instanceof KgxColor) return new ColorModel(input, 1);
  const trimmed = input.trim();
  const hex8 = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(trimmed);
  if (hex8) {
    return new ColorModel(
      new KgxColor(
        Number.parseInt(hex8[1]!, 16),
        Number.parseInt(hex8[2]!, 16),
        Number.parseInt(hex8[3]!, 16),
        'rgb',
      ),
      Number.parseInt(hex8[4]!, 16) / 255,
    );
  }
  const rgbaMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(
    trimmed,
  );
  if (rgbaMatch) {
    return new ColorModel(
      new KgxColor(Number(rgbaMatch[1]), Number(rgbaMatch[2]), Number(rgbaMatch[3]), 'rgb'),
      rgbaMatch[4] !== undefined ? Number(rgbaMatch[4]) : 1,
    );
  }
  const hslaMatch = /^hsla\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*,\s*([\d.]+)\s*\)$/i.exec(
    trimmed,
  );
  if (hslaMatch) {
    return new ColorModel(
      parseKgxColor(`hsl(${hslaMatch[1]}, ${hslaMatch[2]}%, ${hslaMatch[3]}%)`),
      Number(hslaMatch[4]),
    );
  }
  return new ColorModel(parseKgxColor(trimmed), 1);
}

export function formatChannelValue(color: ColorModel, channel: ColorChannel): string {
  const val = color.getChannelValue(channel);
  if (channel === 'hue') return `${Math.round(val)}°`;
  if (channel === 'saturation' || channel === 'lightness' || channel === 'brightness') {
    return `${Math.round(val)}%`;
  }
  if (channel === 'alpha') return `${Math.round(val * 100)}%`;
  return String(Math.round(val));
}

export interface ColorPickerContextValue {
  readonly color: ColorModel;
  readonly setColor: (next: ColorModel) => void;
  readonly commitColor: (next: ColorModel) => void;
  readonly open: boolean;
  readonly setOpen: (open: boolean) => void;
  readonly isDisabled: boolean;
}

export const ColorPickerContext = React.createContext<ColorPickerContextValue | null>(null);
