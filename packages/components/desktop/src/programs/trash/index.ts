/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { resolveIconTintColor } from '@kgx/icons';
import { rgba } from '@kgx/ir';
import type { IconGlassShape, IconPicture } from '@kgx/shell';
import type { IconLook } from '../../core/ports.js';
import { TRASH_ICON_URIS } from './assets.js';
import { TRASH_GLASS_SHAPE } from './glass.js';

type Rgb = readonly [r: number, g: number, b: number];

interface TintSpec {
  readonly hex: string;
  readonly strength: number;
  readonly boost?: number;
}

const HEX_COLOR = /^#?([0-9a-f]{6})$/i;

function parseHexRgb(hex: string): Rgb {
  const match = HEX_COLOR.exec(hex.trim());
  if (!match) return [1, 1, 1];
  const n = Number.parseInt(match[1]!, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/** Lifts a dark wash/tint color to peak-channel brightness while preserving exact hue and neutrality. */
function vividRgb([r, g, b]: Rgb): Rgb {
  const peak = Math.max(r, g, b, 1 / 255);
  return [r / peak, g / peak, b / peak];
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function rgbToRgba([r, g, b]: Rgb, alpha = 1) {
  return rgba(Math.round(r * 255), Math.round(g * 255), Math.round(b * 255), alpha);
}

/**
 * Builds a zero-offset diagonal `feColorMatrix` filter definition with luminance compensation.
 * Pure-black shadows and deep smoke stay clean black (zero colored halo outside the bin),
 * while highlights, rim, and papers tint cleanly without losing crisp airy lightness.
 */
function tintFilterDef(id: string, { hex, strength, boost = 1 }: TintSpec): string {
  const vivid = vividRgb(parseHexRgb(hex));
  const rawR = 1 - strength + strength * vivid[0];
  const rawG = 1 - strength + strength * vivid[1];
  const rawB = 1 - strength + strength * vivid[2];
  const luma = 0.2126 * rawR + 0.7152 * rawG + 0.0722 * rawB;
  const gain = boost * (1 + 0.72 * (1 / Math.max(luma, 0.45) - 1));
  const mr = (rawR * gain).toFixed(4);
  const mg = (rawG * gain).toFixed(4);
  const mb = (rawB * gain).toFixed(4);
  return (
    `<filter id="${id}" x="0" y="0" width="256" height="256" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">` +
    `<feColorMatrix type="matrix" values="${mr} 0 0 0 0 0 ${mg} 0 0 0 0 0 ${mb} 0 0 0 0 0 1 0"/>` +
    '</filter>'
  );
}

function svgDataUri(defs: string, body: string): string {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">' +
    (defs ? `<defs>${defs}</defs>` : '') +
    body +
    '</svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/**
 * Composes Full Trash in Clear/Tinted modes:
 *   back cavity/rim (#b) -> diffused interior paper (#i, richly tinted so center never grays)
 *   -> protruding top paper (#p, lighter & closer to crisp frosted white)
 *   -> translucent front glass wall/rim (#b).
 */
function composeFullTrashUri(
  backUri: string,
  interiorPaperUri: string,
  topPaperUri: string,
  frontUri: string,
  binTint?: TintSpec,
  interiorTint?: TintSpec,
  paperTint?: TintSpec,
): string {
  const defs =
    (binTint ? tintFilterDef('b', binTint) : '') +
    (interiorTint ? tintFilterDef('i', interiorTint) : '') +
    (paperTint ? tintFilterDef('p', paperTint) : '');
  const bf = binTint ? ' filter="url(#b)"' : '';
  const inf = interiorTint ? ' filter="url(#i)"' : '';
  const pf = paperTint ? ' filter="url(#p)"' : '';
  return svgDataUri(
    defs,
    `<image href="${backUri}" width="256" height="256"${bf}/>` +
      `<image href="${interiorPaperUri}" width="256" height="256"${inf}/>` +
      `<image href="${topPaperUri}" width="256" height="256"${pf}/>` +
      `<image href="${frontUri}" width="256" height="256"${bf}/>`,
  );
}

function tintEmptyTrashUri(pngUri: string, binTint: TintSpec): string {
  return svgDataUri(
    tintFilterDef('b', binTint),
    `<image href="${pngUri}" width="256" height="256" filter="url(#b)"/>`,
  );
}

/** Tinting applies strictly in Clear (dark wallpaper wash) and Tinted (accent) icon modes. */
function binAndPaperTints(look: IconLook): {
  readonly bin?: TintSpec;
  readonly interior?: TintSpec;
  readonly paper?: TintSpec;
} {
  if (look.appearance === 'tinted') {
    const hex = resolveIconTintColor(look.tint);
    if (look.dark) {
      return {
        bin: { hex, strength: 0.78, boost: 1.12 },
        // Interior paper behind smoked glass keeps full accent chroma so center never grays.
        interior: { hex, strength: 0.92, boost: 0.95 },
        // Protruding top paper stays airy and closer to crisp white with a subtle tint kiss.
        paper: { hex, strength: 0.22, boost: 1.08 },
      };
    }
    return {
      bin: { hex, strength: 0.54, boost: 1.04 },
      interior: { hex, strength: 0.78, boost: 1.0 },
      paper: { hex, strength: 0.1, boost: 1.06 },
    };
  }
  if (look.appearance === 'clear' && look.dark && look.wash) {
    return {
      bin: { hex: look.wash, strength: 0.72, boost: 1.06 },
      // Interior paper inside Clear Dark glass stays warmly/coolly saturated (no gray center!).
      interior: { hex: look.wash, strength: 0.9, boost: 0.94 },
      // Protruding top paper stays crisp near-white matching neighboring Clear icon symbols.
      paper: { hex: look.wash, strength: 0.14, boost: 1.05 },
    };
  }
  return {};
}

/** Returns the studio-lit (and independently bin/paper-tinted in Clear/Tinted) Trash image URI. */
export function trashIconSrc(full: boolean, look: IconLook): string {
  const night = look.appearance === 'dark' || look.dark;
  const crystal = look.appearance === 'clear' || look.appearance === 'tinted';

  // Default and Dark modes stay pure untinted studio-lit PNGs.
  if (!crystal) {
    if (full) return night ? TRASH_ICON_URIS.darkFull : TRASH_ICON_URIS.lightFull;
    return night ? TRASH_ICON_URIS.darkEmpty : TRASH_ICON_URIS.lightEmpty;
  }

  const { bin, interior, paper } = binAndPaperTints(look);
  if (!full) {
    const raw = night ? TRASH_ICON_URIS.clearDarkEmpty : TRASH_ICON_URIS.clearLightEmpty;
    return bin ? tintEmptyTrashUri(raw, bin) : raw;
  }

  const back = night ? TRASH_ICON_URIS.clearDarkBack : TRASH_ICON_URIS.clearLightBack;
  const front = night ? TRASH_ICON_URIS.clearDarkFront : TRASH_ICON_URIS.clearLightFront;
  return composeFullTrashUri(
    back,
    TRASH_ICON_URIS.paperInteriorMono,
    TRASH_ICON_URIS.paperTopMono,
    front,
    bin,
    interior,
    paper,
  );
}

/** Returns the Dock/Shell `IconPicture` for Trash with exact `can.svg` Liquid Glass underneath. */
export function trashIconPicture(full: boolean, look: IconLook): IconPicture {
  let glassShape: IconGlassShape = TRASH_GLASS_SHAPE;
  if (look.appearance === 'tinted') {
    const accent = parseHexRgb(resolveIconTintColor(look.tint));
    if (look.dark) {
      // Deep obsidian-tinted glass plate matching dark Tinted app icons, preventing complementary
      // wallpapers (e.g. blue tint on copper) from washing the bin out to muddy gray.
      const deepTint = mixRgb([0.08, 0.085, 0.1], accent, 0.28);
      glassShape = {
        ...TRASH_GLASS_SHAPE,
        tintColor: rgbToRgba(deepTint),
        tintOpacity: 0.78,
      };
    } else {
      glassShape = {
        ...TRASH_GLASS_SHAPE,
        tintColor: rgbToRgba(accent),
        tintOpacity: 0.78,
      };
    }
  } else if (look.appearance === 'clear' && look.dark && look.wash) {
    // Content-aware optical glass behind smoked Clear Dark Trash: picks up local wallpaper or
    // vivid window hues per pixel and falls back to crisp monochrome over neutral/dark windows.
    const wash = parseHexRgb(look.wash);
    const lifted = mixRgb(wash, vividRgb(wash), 0.5);
    glassShape = {
      ...TRASH_GLASS_SHAPE,
      tintColor: rgbToRgba(lifted),
      tintOpacity: 0.34,
      adaptiveChroma: 1,
    };
  }
  return {
    src: trashIconSrc(full, look),
    glass: true,
    glassShape,
    rim: false,
  };
}

export { TRASH_GLASS_SHAPE } from './glass.js';
export {
  measureTrashCoverage,
  sameTrashCoverage,
  trashTileRect,
  type TrashCoverage,
  type TrashSplitCorner,
  type TrashSplitSide,
} from './overlap.js';
