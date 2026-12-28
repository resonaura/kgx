/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { rgba } from '@kgx/ir';
import {
  CLOCK_ARABIC as ARABIC,
  CLOCK_CALIFORNIA as CALIFORNIA,
  CLOCK_CARDINAL_3 as CARDINAL_3,
  CLOCK_CARDINAL_4 as CARDINAL_4,
  CLOCK_CHRONO_MIN as CHRONO_MIN,
  CLOCK_ROMAN as ROMAN,
  resolveMonoDialSpec,
  solarisSkyStops,
  type ClockFaceId,
  type DialVisualSpec,
} from './clock-types.js';

export { CLOCK_FACES } from './clock-types.js';
export type {
  ClockFaceId,
  DialCanvasSpec,
  DialHandPalette,
  DialHandStyle,
  DialShape,
  DialTextureKind,
  DialVisualSpec,
  ZoneClockState,
} from './clock-types.js';

/** Resolves complete geometry, surface, typography, and hand specifications for all 12 faces. */
export function resolveDialSpec(
  face: ClockFaceId,
  params: {
    readonly isDay: boolean;
    readonly hour: number;
    readonly dark: boolean;
    readonly mono: boolean;
    readonly compact: boolean;
  },
): DialVisualSpec {
  const { isDay, hour, dark, mono, compact } = params;
  const isCircle =
    face === 'classic' ||
    face === 'railway' ||
    face === 'meridian' ||
    face === 'mac-i' ||
    face === 'mac-ii';
  const shape = isCircle ? 'circle' : 'squircle';
  if (mono) return resolveMonoDialSpec(face, shape, dark, compact);

  switch (face) {
    case 'lunar':
      return {
        shape: 'squircle',
        texture: 'enamel-depth',
        handStyle: 'dauphine',
        complication: 'lunar-aperture',
        sculptedBatons: true,
        darkCard: true,
        labels: compact ? [] : CARDINAL_3,
        labelFont: 'serif',
        labelScale: 1.02,
        labelInset: 0.145,
        mutedInk: rgba(188, 202, 228, 0.7),
        hands: {
          light: '#F4F6FA',
          shade: '#A7B4C9',
          second: '#8EC5FF',
          capOuter: '#E8EEF8',
          capInner: '#10182A',
          tailStyle: 'counterweight',
        },
        canvas: {
          bgTop: '#131D36',
          bgBottom: '#0B1122',
          bgEdge: '#070B16',
          sheenRgb: [148, 186, 255],
          sheenStrength: 0.08,
          tickMajor: '#E6ECF8',
          tickMinor: 'rgba(182,198,228,0.34)',
          numeralColor: '#EDF2FC',
          accentColor: '#98C8FF',
          hairline: 'rgba(202,218,246,0.2)',
        },
      };

    case 'observatory':
      return {
        shape: 'squircle',
        texture: 'starfield',
        handStyle: 'baton',
        complication: 'observatory-moon',
        sculptedBatons: true,
        darkCard: true,
        labels: [],
        labelFont: 'mono',
        labelScale: 0.9,
        labelInset: 0.18,
        mutedInk: rgba(186, 204, 232, 0.72),
        hands: {
          light: '#F2F6FC',
          shade: '#9AA9C2',
          lume: '#D6ECFF',
          second: '#9BD2FF',
          capOuter: '#E2ECFA',
          capInner: '#060912',
          tailStyle: 'needle',
        },
        canvas: {
          bgTop: '#0A1020',
          bgBottom: '#05070E',
          bgEdge: '#030408',
          tickMajor: '#E2ECFA',
          tickMinor: 'rgba(176,196,232,0.32)',
          numeralColor: '#E8F0FC',
          accentColor: '#9BD2FF',
          hairline: 'rgba(196,214,244,0.18)',
        },
      };

    case 'typograph': {
      const d = dark;
      return {
        shape: 'squircle',
        texture: 'paper-grain',
        handStyle: 'sword',
        darkCard: d,
        labels: compact ? [] : CARDINAL_4,
        labelFont: 'bold-editorial',
        labelScale: 1.45,
        labelInset: 0.155,
        mutedInk: d ? rgba(242, 240, 234, 0.56) : rgba(28, 28, 30, 0.52),
        hands: {
          light: d ? '#F5F3EE' : '#18181A',
          shade: d ? '#C2C0B8' : '#323236',
          second: '#FF5428',
          capOuter: '#FF5428',
          capInner: d ? '#151517' : '#F4F1EA',
          tailStyle: 'counterweight',
        },
        canvas: {
          bgTop: d ? '#18181B' : '#F5F2EB',
          bgBottom: d ? '#121214' : '#ECE7DC',
          bgEdge: d ? '#0E0E10' : '#E4DEC9',
          tickMajor: d ? '#F0EEE8' : '#1A1A1C',
          tickMinor: d ? 'rgba(240,238,232,0.28)' : 'rgba(26,26,28,0.26)',
          numeralColor: d ? '#F5F3EE' : '#161618',
          accentColor: '#FF5428',
          hairline: d ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.08)',
        },
      };
    }

    case 'atelier': {
      const d = dark;
      return {
        shape: 'squircle',
        texture: 'paper-grain',
        handStyle: 'sword',
        railwayTrack: true,
        radialLabels: true,
        darkCard: d,
        labels: compact ? [] : ROMAN,
        labelFont: 'serif',
        labelScale: 0.9,
        labelInset: 0.18,
        mutedInk: d ? rgba(226, 224, 218, 0.54) : rgba(32, 34, 40, 0.48),
        hands: {
          light: d ? '#8CC0FF' : '#194696',
          shade: d ? '#4A7EC2' : '#0D295E',
          second: d ? '#8CC0FF' : '#194696',
          capOuter: d ? '#8CC0FF' : '#194696',
          capInner: d ? '#16181E' : '#F5F2EB',
          tailStyle: 'needle',
        },
        canvas: {
          bgTop: d ? '#191C24' : '#F7F4EC',
          bgBottom: d ? '#12141B' : '#EFEBE0',
          bgEdge: d ? '#0E1016' : '#E7E1D3',
          tickMajor: d ? '#ECE9E0' : '#1C1E24',
          tickMinor: d ? 'rgba(236,233,224,0.34)' : 'rgba(28,30,36,0.36)',
          numeralColor: d ? '#EFECE4' : '#1A1C22',
          accentColor: d ? '#8CC0FF' : '#194696',
          hairline: d ? 'rgba(236,233,224,0.22)' : 'rgba(28,30,36,0.22)',
        },
      };
    }

    case 'california': {
      const d = dark || !isDay;
      return {
        shape: 'squircle',
        texture: 'paper-grain',
        handStyle: 'syringe',
        darkCard: d,
        labels: compact ? [] : CALIFORNIA,
        labelFont: 'sans',
        labelScale: 1.02,
        labelInset: 0.165,
        mutedInk: d ? rgba(230, 230, 230, 0.54) : rgba(32, 32, 32, 0.5),
        hands: {
          light: d ? '#F2F2F2' : '#202020',
          shade: d ? '#B8B8B8' : '#404040',
          lume: d ? '#FFFFFF' : undefined,
          second: d ? '#F2F2F2' : '#202020',
          capOuter: d ? '#F2F2F2' : '#202020',
          capInner: d ? '#1A1A1A' : '#E1E1E1',
          tailStyle: 'counterweight',
        },
        canvas: {
          bgTop: d ? '#222222' : '#EFEFEF',
          bgBottom: d ? '#181818' : '#E0E0E0',
          bgEdge: d ? '#111111' : '#D3D3D3',
          tickMajor: d ? '#EAEAEA' : '#222222',
          tickMinor: d ? 'rgba(230,230,230,0.3)' : 'rgba(34,34,34,0.28)',
          numeralColor: d ? '#F2F2F2' : '#202020',
          accentColor: d ? '#F2F2F2' : '#202020',
          hairline: d ? 'rgba(230,230,230,0.16)' : 'rgba(34,34,34,0.16)',
        },
      };
    }

    case 'emerald':
      return {
        shape: 'squircle',
        texture: 'sunray',
        handStyle: 'dauphine',
        sculptedBatons: true,
        dateAt: 3,
        darkCard: true,
        labels: [],
        labelFont: 'sans',
        labelScale: 1,
        labelInset: 0.2,
        mutedInk: rgba(212, 236, 222, 0.62),
        hands: {
          light: '#F7E7B8',
          shade: '#B99240',
          second: '#ECC86E',
          capOuter: '#F4DF9E',
          capInner: '#0C3427',
          tailStyle: 'counterweight',
        },
        canvas: {
          bgTop: '#165842',
          bgBottom: '#0B3326',
          bgEdge: '#062018',
          sheenRgb: [110, 232, 184],
          sheenStrength: 0.2,
          tickMajor: '#F2DC9B',
          tickMinor: 'rgba(222,238,228,0.3)',
          numeralColor: '#F5E5B4',
          accentColor: '#E8C468',
          hairline: 'rgba(242,220,155,0.24)',
          dateBg: '#08241B',
          dateInk: '#F5E5B4',
        },
      };

    case 'solaris': {
      const [top, mid, bot] = solarisSkyStops(hour);
      return {
        shape: 'squircle',
        texture: 'solaris-sky',
        handStyle: 'baton',
        darkCard: true,
        labels: [],
        labelFont: 'sans',
        labelScale: 0.9,
        labelInset: 0.19,
        mutedInk: rgba(255, 255, 255, 0.72),
        hands: {
          light: '#FFFFFF',
          shade: '#DCE6F5',
          second: '#FFE082',
          capOuter: '#FFFFFF',
          capInner: top,
          tailStyle: 'needle',
        },
        canvas: {
          bgTop: top,
          bgBottom: mid,
          bgEdge: bot,
          tickMajor: 'rgba(255,255,255,0.92)',
          tickMinor: 'rgba(255,255,255,0.34)',
          numeralColor: '#FFFFFF',
          accentColor: '#FFE082',
          hairline: 'rgba(255,255,255,0.24)',
        },
      };
    }

    case 'chrono':
      return {
        shape: 'squircle',
        texture: 'matte',
        handStyle: 'baton',
        complication: 'chrono-twin',
        sculptedBatons: false,
        dateAt: 6,
        darkCard: true,
        labels: compact ? [] : CHRONO_MIN,
        labelFont: 'mono',
        labelScale: 0.72,
        labelInset: 0.158,
        mutedInk: rgba(182, 190, 204, 0.68),
        hands: {
          light: '#F6F8FC',
          shade: '#B0B8C6',
          lume: '#E8FFF6',
          second: '#FF3B30',
          capOuter: '#FF3B30',
          capInner: '#131519',
          tailStyle: 'ring',
        },
        canvas: {
          bgTop: '#1A1D23',
          bgBottom: '#13151A',
          bgEdge: '#0E1014',
          tickMajor: '#F2F5FA',
          tickMinor: 'rgba(206,214,228,0.34)',
          numeralColor: 'rgba(220,226,238,0.78)',
          accentColor: '#FF3B30',
          hairline: 'rgba(255,255,255,0.16)',
          dateBg: '#0B0D11',
          dateInk: '#F4F6FA',
        },
      };

    case 'monolith': {
      const d = dark;
      return {
        shape: 'squircle',
        texture: 'satin-concentric',
        handStyle: 'dauphine',
        sculptedBatons: true,
        cardinalOnlyTicks: true,
        dateAt: 6,
        darkCard: d,
        labels: [],
        labelFont: 'sans',
        labelScale: 0.9,
        labelInset: 0.19,
        mutedInk: d ? rgba(214, 218, 226, 0.56) : rgba(48, 52, 60, 0.52),
        hands: {
          light: d ? '#F0F3F8' : '#24272E',
          shade: d ? '#8C94A2' : '#585E6B',
          second: d ? '#FFD60A' : '#E85D04',
          capOuter: d ? '#D8DEE8' : '#2C3038',
          capInner: d ? '#1B1E24' : '#E2E5EC',
          tailStyle: 'needle',
        },
        canvas: {
          bgTop: d ? '#252930' : '#E8EBF0',
          bgBottom: d ? '#1A1D22' : '#D5D9E2',
          bgEdge: d ? '#13161A' : '#C8CDD8',
          sheenRgb: d ? [190, 200, 220] : [255, 255, 255],
          sheenStrength: d ? 0.1 : 0.24,
          tickMajor: d ? '#E4E8F0' : '#1E2128',
          tickMinor: d ? 'rgba(228,232,240,0.28)' : 'rgba(30,33,40,0.26)',
          numeralColor: d ? '#ECEFF4' : '#1C1F26',
          accentColor: d ? '#FFD60A' : '#E85D04',
          hairline: d ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.12)',
          dateBg: d ? '#14171C' : '#F4F6FA',
          dateInk: d ? '#E8ECF4' : '#1C1F26',
        },
      };
    }

    case 'railway':
      return {
        shape: 'circle',
        texture: 'matte',
        handStyle: 'railway',
        darkCard: false,
        labels: [],
        labelFont: 'sans',
        labelScale: 1,
        labelInset: 0.2,
        mutedInk: rgba(20, 20, 22, 0.52),
        hands: {
          light: '#111113',
          shade: '#111113',
          second: '#DA2020',
          capOuter: '#DA2020',
          capInner: '#DA2020',
          tailStyle: 'lollipop',
        },
        canvas: {
          bgTop: '#FFFFFF',
          bgBottom: '#FAFAFB',
          bgEdge: '#F2F2F5',
          tickMajor: '#111113',
          tickMinor: '#111113',
          numeralColor: '#111113',
          accentColor: '#DA2020',
          hairline: 'rgba(0,0,0,0.1)',
        },
      };

    case 'meridian': {
      const light = !dark && isDay;
      return {
        shape: 'circle',
        texture: 'satin-concentric',
        handStyle: 'classic',
        darkCard: !light,
        labels: [],
        labelFont: 'sans',
        labelScale: 1,
        labelInset: 0.2,
        mutedInk: light ? rgba(20, 20, 24, 0.48) : rgba(242, 244, 248, 0.48),
        hands: {
          light: light ? '#161618' : '#F4F5F8',
          shade: light ? '#34363C' : '#B4B8C4',
          second: '#FF9F0A',
          capOuter: '#FF9F0A',
          capInner: light ? '#FAFAFC' : '#1A1B1F',
          tailStyle: 'needle',
        },
        canvas: {
          bgTop: light ? '#FAFAFC' : '#1F2026',
          bgBottom: light ? '#F0F1F5' : '#15161B',
          bgEdge: light ? '#E6E8EE' : '#101116',
          sheenRgb: light ? [255, 255, 255] : [170, 180, 204],
          sheenStrength: light ? 0.2 : 0.08,
          tickMajor: light ? '#161618' : '#F2F4F8',
          tickMinor: light ? 'rgba(22,22,24,0.3)' : 'rgba(242,244,248,0.3)',
          numeralColor: light ? '#161618' : '#F2F4F8',
          accentColor: '#FF9F0A',
          hairline: light ? 'rgba(22,22,24,0.14)' : 'rgba(242,244,248,0.14)',
        },
      };
    }

    case 'mac-i':
    case 'mac-ii':
    case 'mac-iii':
    case 'classic':
    default: {
      const light = isDay;
      const bg = light ? '#FFFFFF' : '#2C2C2E';
      // The card of the squircle is glass, and the wallpaper shows through its face.
      const glass = light ? 'rgba(255,255,255,0.72)' : 'rgba(44,44,46,0.62)';
      const ground = face === 'mac-iii' ? glass : bg;
      return {
        shape: face === 'mac-iii' ? 'squircle' : 'circle',
        texture: 'matte',
        handStyle: 'classic',
        darkCard: !light,
        labels:
          face === 'mac-ii'
            ? []
            : face === 'mac-iii'
              ? ['12', null, null, '3', null, null, '6', null, null, '9', null, null]
              : compact
                ? []
                : ARABIC,
        labelFont: 'sans',
        labelScale: 1.06,
        labelInset: 0.155,
        mutedInk: light ? rgba(20, 20, 22, 0.45) : rgba(245, 245, 247, 0.46),
        hands: {
          light: light ? '#141416' : '#F5F5F7',
          shade: light ? '#141416' : '#F5F5F7',
          second: '#FF9F0A',
          capOuter: '#FF9F0A',
          capInner: bg,
          tailStyle: 'needle',
        },
        canvas: {
          bgTop: ground,
          bgBottom: ground,
          bgEdge: ground,
          tickMajor: light ? '#141416' : '#F4F4F6',
          tickMinor: light ? 'rgba(20,20,22,0.32)' : 'rgba(244,244,246,0.34)',
          numeralColor: light ? '#141416' : '#F5F5F7',
          accentColor: '#FF9F0A',
          hairline: 'rgba(0,0,0,0)',
        },
      };
    }
  }
}
