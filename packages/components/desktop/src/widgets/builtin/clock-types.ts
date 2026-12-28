/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { colorToken, type ColorValue } from '@kgx/ir';

export const CLOCK_FACES = [
  { value: 'classic', label: 'Classic (Day/Night)' },
  { value: 'digital', label: 'Clock Digital' },
  { value: 'mac-i', label: 'Clock I' },
  { value: 'mac-ii', label: 'Clock II' },
  { value: 'mac-iii', label: 'Clock III' },
  { value: 'lunar', label: 'Lunar Horizon' },
  { value: 'observatory', label: 'Observatory Moon' },
  { value: 'typograph', label: 'Typograph Squircle' },
  { value: 'atelier', label: 'Atelier Roman' },
  { value: 'california', label: 'California Cushion' },
  { value: 'emerald', label: 'Sunray Emerald' },
  { value: 'solaris', label: 'Solaris Horizon' },
  { value: 'chrono', label: 'Chrono Instrument' },
  { value: 'monolith', label: 'Monolith Titanium' },
  { value: 'railway', label: 'Station Railway' },
  { value: 'meridian', label: 'Meridian Concentric' },
] as const;

export type ClockFaceId = (typeof CLOCK_FACES)[number]['value'];

export type DialShape = 'squircle' | 'circle';

export type DialTextureKind =
  | 'matte'
  | 'paper-grain'
  | 'sunray'
  | 'satin-concentric'
  | 'starfield'
  | 'solaris-sky'
  | 'enamel-depth';

export type DialHandStyle = 'classic' | 'dauphine' | 'sword' | 'syringe' | 'baton' | 'railway';

export interface ZoneClockState {
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly ms: number;
  readonly wallMs: number;
  readonly dayOfMonth: number;
  readonly digital: string;
  readonly isDay: boolean;
  /** Hours from the time here. */
  readonly offsetHours: number;
}

export interface DialHandPalette {
  readonly light: string;
  readonly shade: string;
  readonly lume?: string;
  readonly second: string;
  readonly capOuter: string;
  readonly capInner: string;
  readonly tailStyle: 'needle' | 'counterweight' | 'lollipop' | 'ring';
}

export interface DialCanvasSpec {
  readonly bgTop: string;
  readonly bgBottom: string;
  readonly bgEdge: string;
  readonly sheenRgb?: readonly [number, number, number];
  readonly sheenStrength?: number;
  readonly tickMajor: string;
  readonly tickMinor: string;
  readonly numeralColor: string;
  readonly accentColor: string;
  readonly hairline: string;
  readonly dateBg?: string;
  readonly dateInk?: string;
}

export interface DialVisualSpec {
  readonly shape: DialShape;
  readonly texture: DialTextureKind;
  readonly handStyle: DialHandStyle;
  readonly complication?: 'lunar-aperture' | 'observatory-moon' | 'chrono-twin';
  readonly dateAt?: 3 | 6;
  readonly railwayTrack?: boolean;
  readonly sculptedBatons?: boolean;
  readonly cardinalOnlyTicks?: boolean;
  readonly darkCard: boolean;
  readonly labels: readonly (string | null)[];
  readonly labelFont: 'sans' | 'serif' | 'mono' | 'bold-editorial';
  readonly labelScale: number;
  readonly labelInset: number;
  readonly radialLabels?: boolean;
  readonly mutedInk: ColorValue;
  readonly hands: DialHandPalette;
  readonly canvas: DialCanvasSpec;
}

export const CLOCK_ARABIC = [
  '12',
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
] as const;
export const CLOCK_ROMAN = [
  'XII',
  'I',
  'II',
  'III',
  'IV',
  'V',
  'VI',
  'VII',
  'VIII',
  'IX',
  'X',
  'XI',
] as const;
export const CLOCK_CALIFORNIA = [
  '▼',
  'I',
  'II',
  '—',
  '4',
  '5',
  '—',
  '7',
  '8',
  '—',
  'X',
  'XI',
] as const;
export const CLOCK_CARDINAL_4 = [
  '12',
  null,
  null,
  '3',
  null,
  null,
  '6',
  null,
  null,
  '9',
  null,
  null,
] as const;
export const CLOCK_CARDINAL_3 = [
  '12',
  null,
  null,
  '3',
  null,
  null,
  null,
  null,
  null,
  '9',
  null,
  null,
] as const;
export const CLOCK_CHRONO_MIN = [
  '60',
  '05',
  '10',
  '15',
  '20',
  '25',
  '30',
  '35',
  '40',
  '45',
  '50',
  '55',
] as const;

export function solarisSkyStops(hour: number): readonly [string, string, string] {
  if (hour >= 5 && hour < 8) return ['#1E2A4F', '#7A4C6E', '#E3976B'];
  if (hour >= 8 && hour < 16) return ['#184E94', '#2D7AC4', '#6CB2E8'];
  if (hour >= 16 && hour < 20) return ['#1C2B54', '#9A545E', '#E69B56'];
  return ['#080E1E', '#122142', '#1F3663'];
}

export function resolveMonoDialSpec(
  face: ClockFaceId,
  shape: DialShape,
  dark: boolean,
  compact: boolean,
): DialVisualSpec {
  const ink = dark ? 'rgba(246,248,252,0.9)' : 'rgba(18,22,30,0.9)';
  const shade = dark ? 'rgba(205,212,226,0.72)' : 'rgba(54,60,72,0.72)';
  const muted = dark ? 'rgba(246,248,252,0.36)' : 'rgba(18,22,30,0.36)';
  const hairline = dark ? 'rgba(246,248,252,0.16)' : 'rgba(18,22,30,0.16)';
  const labels = compact
    ? []
    : face === 'atelier'
      ? CLOCK_ROMAN
      : face === 'california'
        ? CLOCK_CALIFORNIA
        : face === 'typograph'
          ? CLOCK_CARDINAL_4
          : face === 'lunar'
            ? CLOCK_CARDINAL_3
            : face === 'chrono'
              ? CLOCK_CHRONO_MIN
              : face === 'classic' || face === 'mac-i'
                ? CLOCK_ARABIC
                : face === 'mac-iii'
                  ? CLOCK_CARDINAL_4
                  : [];
  return {
    shape,
    texture: 'matte',
    handStyle:
      face === 'railway'
        ? 'railway'
        : face === 'classic' || face.startsWith('mac-')
          ? 'classic'
          : 'dauphine',
    complication:
      face === 'lunar'
        ? 'lunar-aperture'
        : face === 'observatory'
          ? 'observatory-moon'
          : face === 'chrono'
            ? 'chrono-twin'
            : undefined,
    railwayTrack: face === 'atelier',
    darkCard: dark,
    labels,
    labelFont: face === 'atelier' ? 'serif' : face === 'typograph' ? 'bold-editorial' : 'sans',
    labelScale: face === 'typograph' ? 1.42 : face === 'chrono' ? 0.72 : 1,
    labelInset: face === 'atelier' ? 0.178 : face === 'california' ? 0.165 : 0.155,
    mutedInk: colorToken('textSecondary'),
    hands: {
      light: ink,
      shade,
      second: ink,
      capOuter: ink,
      capInner: dark ? '#181B22' : '#F2F4F8',
      tailStyle: face === 'railway' ? 'lollipop' : 'counterweight',
    },
    canvas: {
      bgTop: 'rgba(0,0,0,0)',
      bgBottom: 'rgba(0,0,0,0)',
      bgEdge: 'rgba(0,0,0,0)',
      tickMajor: ink,
      tickMinor: muted,
      numeralColor: ink,
      accentColor: ink,
      hairline,
    },
  };
}
