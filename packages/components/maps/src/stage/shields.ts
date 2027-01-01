/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DrawingBoard } from '../library.js';
import type { MakeBoard } from './pictures.js';
import {
  drawAutobahnHex,
  drawCrestPath,
  drawInvertedTriangle,
  drawMapleLeaf,
  drawOctagon,
  drawRoundedBadge,
} from './shield-shapes.js';

export type ShieldKind =
  | 'ca-transcanada'
  | 'ca-bc'
  | 'ca-on'
  | 'ca-qc-auto'
  | 'ca-qc-route'
  | 'ca-prov'
  | 'us-interstate'
  | 'us-highway'
  | 'us-ca'
  | 'us-state'
  | 'eu-eroad'
  | 'de-autobahn'
  | 'de-bundes'
  | 'fr-red'
  | 'fr-yellow'
  | 'gb-motorway'
  | 'gb-primary'
  | 'it-auto'
  | 'it-blue'
  | 'es-blue'
  | 'es-red'
  | 'ua-blue'
  | 'ru-blue'
  | 'ch-red'
  | 'pl-red'
  | 'jp-exp'
  | 'jp-nat'
  | 'kr-exp'
  | 'cn-exp'
  | 'cn-nat'
  | 'au-green'
  | 'nz-red'
  | 'mx-fed'
  | 'sa-white'
  | 'generic-motorway'
  | 'generic-trunk'
  | 'generic-road';

interface ShieldSpec {
  readonly kind: ShieldKind;
  readonly label: string;
}

/** Resolves any OpenMapTiles / OSM Americana `network` + `class` + `ref` into a real country shield style. */
export function resolveShield(network: string, roadClass: string, rawRef: string): ShieldSpec | null {
  const ref = rawRef.trim();
  if (!ref || ref.length > 9) return null;
  const net = network.trim().toLowerCase();
  const cls = roadClass.trim().toLowerCase();
  const cleanNum = (prefixRe: RegExp): string => ref.replace(prefixRe, '').trim() || ref;

  // Canada (Trans-Canada + all provinces/territories)
  if (net.includes('transcanada') || net === 'ca:tch') {
    return { kind: 'ca-transcanada', label: cleanNum(/^(?:tch|hwy|hw|route|rt)\s*-?\s*/i) };
  }
  if (net.startsWith('ca:bc')) {
    return { kind: 'ca-bc', label: cleanNum(/^(?:bc|hwy)\s*-?\s*/i) };
  }
  if (net.startsWith('ca:on')) {
    return { kind: 'ca-on', label: cleanNum(/^(?:on|hwy|qew\s*)\s*-?\s*/i) };
  }
  if (net.startsWith('ca:qc:a') || (net.startsWith('ca:qc') && cls === 'motorway')) {
    return { kind: 'ca-qc-auto', label: cleanNum(/^(?:a|qc)\s*-?\s*/i) };
  }
  if (net.startsWith('ca:qc')) {
    return { kind: 'ca-qc-route', label: cleanNum(/^(?:r|qc)\s*-?\s*/i) };
  }
  if (net.startsWith('ca:') || net.startsWith('ca-')) {
    return { kind: 'ca-prov', label: cleanNum(/^(?:ab|sk|mb|nb|ns|pe|nl|yt|nt|nu|hwy)\s*-?\s*/i) };
  }

  // United States (Interstate, US Route, State routes)
  if (net === 'us:i' || net === 'us-interstate' || net.startsWith('us:i:')) {
    return { kind: 'us-interstate', label: cleanNum(/^i\s*-?\s*/i) };
  }
  if (net === 'us:us' || net === 'us-highway' || net.startsWith('us:us:')) {
    return { kind: 'us-highway', label: cleanNum(/^us\s*-?\s*/i) };
  }
  if (net === 'us:ca' || net.startsWith('us:ca:')) {
    return { kind: 'us-ca', label: cleanNum(/^(?:ca|sr)\s*-?\s*/i) };
  }
  if (net.startsWith('us:') || net === 'us-state') {
    return { kind: 'us-state', label: cleanNum(/^[a-z]{2}\s*-?\s*/i) };
  }

  // Pan-European E-roads
  if (net === 'e-road' || net === 'int:e' || net === 'europe:e') {
    const label = /^e/i.test(ref) ? ref.replace(/^e\s*-?\s*/i, 'E') : `E${ref}`;
    return { kind: 'eu-eroad', label };
  }

  // Germany
  if (net === 'de:autobahn' || net === 'de-autobahn' || (net.startsWith('de:') && cls === 'motorway')) {
    return { kind: 'de-autobahn', label: cleanNum(/^a\s*-?\s*/i) };
  }
  if (net.startsWith('de:') || net === 'de-bundesstrasse') {
    return { kind: 'de-bundes', label: cleanNum(/^b\s*-?\s*/i) };
  }

  // France & Belgium/Luxembourg
  if (net.startsWith('fr:a') || net.startsWith('fr:n') || net === 'fr-autoroute' || net === 'fr-national') {
    return { kind: 'fr-red', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('fr:d') || net.startsWith('fr:m') || net.startsWith('fr:')) {
    return { kind: 'fr-yellow', label: ref.replace(/\s+/g, '') };
  }

  // United Kingdom & Ireland
  if (net.startsWith('gb:m') || net === 'gb-motorway' || net.startsWith('ie:m')) {
    return { kind: 'gb-motorway', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('gb:') || net.startsWith('gb-') || net.startsWith('ie:')) {
    return { kind: 'gb-primary', label: ref.replace(/\s+/g, '') };
  }

  // Italy
  if (net.startsWith('it:a') || net === 'it-autostrada') {
    return { kind: 'it-auto', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('it:')) return { kind: 'it-blue', label: ref.replace(/\s+/g, '') };

  // Spain & Portugal
  if (net.startsWith('es:a') || net.startsWith('es:ap') || net.startsWith('pt:a')) {
    return { kind: 'es-blue', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('es:n') || net.startsWith('es:') || net.startsWith('pt:')) {
    return { kind: 'es-red', label: ref.replace(/\s+/g, '') };
  }

  // Ukraine
  if (net.startsWith('ua:')) return { kind: 'ua-blue', label: ref };

  // Russia / Belarus / Kazakhstan
  if (net.startsWith('ru:') || net.startsWith('by:') || net.startsWith('kz:')) {
    return { kind: 'ru-blue', label: ref };
  }

  // Switzerland / Austria / Poland / Central & Northern Europe
  if (net.startsWith('ch:') || net.startsWith('pl:') || net.startsWith('cz:') || net.startsWith('sk:') || net.startsWith('nl:a')) {
    return { kind: net.startsWith('ch:') ? 'ch-red' : 'pl-red', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('at:') || net.startsWith('hr:') || net.startsWith('si:') || net.startsWith('gr:') || net.startsWith('hu:')) {
    return { kind: cls === 'motorway' ? 'es-blue' : 'eu-eroad', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('nl:n') || net.startsWith('dk:') || net.startsWith('fi:')) {
    return { kind: 'fr-yellow', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('se:') || net.startsWith('no:') || net.startsWith('be:') || net.startsWith('ro:') || net.startsWith('bg:') || net.startsWith('tr:')) {
    return { kind: cls === 'motorway' ? 'eu-eroad' : 'es-blue', label: ref.replace(/\s+/g, '') };
  }

  // Asia-Pacific
  if (net.startsWith('jp:e') || (net.startsWith('jp:') && cls === 'motorway')) {
    return { kind: 'jp-exp', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('jp:')) return { kind: 'jp-nat', label: cleanNum(/^(?:jp|r)\s*-?\s*/i) };
  if (net.startsWith('kr:')) return { kind: cls === 'motorway' ? 'kr-exp' : 'jp-nat', label: cleanNum(/^[a-z]+\s*-?\s*/i) };
  if (net.startsWith('cn:exp') || (net.startsWith('cn:') && cls === 'motorway') || net.startsWith('cn:g')) {
    return { kind: 'cn-exp', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('cn:') || net.startsWith('tw:')) {
    return { kind: cls === 'motorway' ? 'jp-exp' : 'cn-nat', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('au:') || net.startsWith('au-')) {
    return { kind: 'au-green', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('nz:')) return { kind: 'nz-red', label: cleanNum(/^sh\s*-?\s*/i) };
  if (net.startsWith('in:') || net.startsWith('sg:') || net.startsWith('my:') || net.startsWith('th:') || net.startsWith('vn:') || net.startsWith('id:')) {
    return { kind: cls === 'motorway' ? 'eu-eroad' : 'au-green', label: ref.replace(/\s+/g, '') };
  }

  // Latin America & Africa & Middle East
  if (net.startsWith('mx:')) return { kind: 'mx-fed', label: cleanNum(/^mx\s*-?\s*/i) };
  if (net.startsWith('br:') || net.startsWith('ar:') || net.startsWith('cl:') || net.startsWith('co:') || net.startsWith('pe:')) {
    return { kind: 'sa-white', label: ref.replace(/\s+/g, '') };
  }
  if (net.startsWith('za:') || net.startsWith('ae:') || net.startsWith('sa:') || net.startsWith('il:')) {
    return { kind: cls === 'motorway' ? 'es-blue' : 'eu-eroad', label: ref.replace(/\s+/g, '') };
  }

  // Ref-pattern fallback when tiles emit generic `network: "road"` or omit network.
  if (/^I[\s-]?\d+$/i.test(ref)) return { kind: 'us-interstate', label: cleanNum(/^i\s*-?\s*/i) };
  if (/^US[\s-]?\d+$/i.test(ref)) return { kind: 'us-highway', label: cleanNum(/^us\s*-?\s*/i) };
  if (/^E[\s-]?\d+$/i.test(ref)) return { kind: 'eu-eroad', label: ref.replace(/^e\s*-?\s*/i, 'E') };
  if (/^[МMНHРPТT][-\s]?\d{1,3}$/u.test(ref) && /[МНРТ]/u.test(ref)) return { kind: 'ua-blue', label: ref };
  if (/^M\d+[A-Z]?$/i.test(ref) && cls === 'motorway') return { kind: 'gb-motorway', label: ref };
  if (/^A\d+$/i.test(ref) && cls === 'motorway') return { kind: 'es-blue', label: ref };
  if (/^G\d{1,4}$/i.test(ref) && cls === 'motorway') return { kind: 'cn-exp', label: ref };
  if (cls === 'motorway') return { kind: 'generic-motorway', label: ref };
  if (cls === 'trunk') return { kind: 'generic-trunk', label: ref };
  return { kind: 'generic-road', label: ref };
}

/** Draws a crisp Retina vector highway shield with country-authentic shape, emblem, and number. */
export function drawHighwayShield(
  rawName: string,
  dark: boolean,
  make: MakeBoard,
): DrawingBoard | undefined {
  let network = '';
  let cls = '';
  let rawRef = '';
  if (rawName.startsWith('shield|')) {
    const parts = rawName.slice(7).split('|');
    if (parts.length < 3) return undefined;
    network = parts[0] ?? '';
    cls = parts[1] ?? '';
    rawRef = parts.slice(2).join('|');
  } else {
    const match = /^shield:([^:]*):([^:]*):([\s\S]+)$/.exec(rawName);
    if (!match) return undefined;
    network = match[1] ?? '';
    cls = match[2] ?? '';
    rawRef = match[3] ?? '';
  }
  const cleanRef = rawRef.replace(/^(?:motorway|trunk|primary|secondary|tertiary):/i, '').trim();
  const spec = resolveShield(network, cls, cleanRef);
  if (!spec) return undefined;
  const { kind, label } = spec;

  const isTall =
    kind === 'ca-transcanada' ||
    kind === 'ca-bc' ||
    kind === 'ca-on' ||
    kind === 'ca-qc-auto' ||
    kind === 'us-interstate' ||
    kind === 'us-highway' ||
    kind === 'us-ca' ||
    kind === 'kr-exp' ||
    kind === 'cn-exp' ||
    kind === 'jp-nat' ||
    kind === 'mx-fed' ||
    kind === 'sa-white';
  const charW = label.length <= 2 ? 6.2 : label.length <= 4 ? 5.6 : 5.1;
  const minW = isTall ? 23 : 24;
  const padX = kind === 'de-autobahn' || kind === 'jp-nat' ? 12 : 9;
  const w = Math.max(minW, Math.min(62, Math.ceil(label.length * charW + padX)));
  const h = isTall ? 23 : 17;

  const board = make(w, h);
  const ctx = board.context;
  let textColor = '#ffffff';
  let textY = h * 0.52;
  let fontSize = label.length > 5 ? 8.5 : label.length > 3 ? 9.5 : 10.5;

  switch (kind) {
    case 'ca-transcanada': {
      drawRoundedBadge(ctx, w, h, 4.5, '#0b6e3f', '#ffffff', 'rgba(255,255,255,0.65)');
      ctx.fillStyle = '#ffffff';
      drawMapleLeaf(ctx, w * 0.5, 6.2, 1.0);
      textY = 16.8;
      fontSize = Math.min(fontSize, 9.5);
      break;
    }
    case 'ca-bc': {
      drawCrestPath(ctx, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#154d9c';
      ctx.fillRect(0, 0, w, 6.2);
      ctx.fillStyle = '#f2c12e';
      ctx.fillRect(w * 0.5 - 3, 2.2, 6, 2.2);
      ctx.restore();
      drawCrestPath(ctx, w, h);
      ctx.strokeStyle = '#154d9c';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      textColor = '#0d2c5e';
      textY = 14.5;
      break;
    }
    case 'ca-on':
    case 'mx-fed':
    case 'sa-white': {
      drawCrestPath(ctx, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#1d2430';
      ctx.fillRect(0, 0, w, 5.2);
      ctx.restore();
      drawCrestPath(ctx, w, h);
      ctx.strokeStyle = '#1d2430';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      textColor = '#11161f';
      textY = 14.3;
      break;
    }
    case 'ca-qc-auto':
    case 'us-interstate':
    case 'kr-exp': {
      drawCrestPath(ctx, w, h);
      ctx.fillStyle = '#1652a8';
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = '#c82333';
      ctx.fillRect(0, 0, w, 6.2);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 6.0, w, 0.9);
      ctx.restore();
      drawCrestPath(ctx, w, h);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      textColor = '#ffffff';
      textY = 14.7;
      break;
    }
    case 'ca-qc-route':
    case 'us-ca': {
      drawCrestPath(ctx, w, h);
      ctx.fillStyle = '#0d7244';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
      textColor = '#ffffff';
      textY = 12.6;
      break;
    }
    case 'ca-prov':
    case 'us-highway': {
      drawCrestPath(ctx, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1b2230';
      ctx.lineWidth = 1.25;
      ctx.fill();
      ctx.stroke();
      textColor = '#11161f';
      textY = 12.4;
      break;
    }
    case 'us-state': {
      drawRoundedBadge(ctx, w, h, h * 0.48, '#ffffff', '#1d2430');
      textColor = '#11161f';
      break;
    }
    case 'eu-eroad': {
      drawRoundedBadge(ctx, w, h, 3.2, '#0e7d45', '#ffffff');
      break;
    }
    case 'de-autobahn': {
      drawAutobahnHex(ctx, w, h);
      ctx.fillStyle = '#1357a6';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'de-bundes':
    case 'fr-yellow': {
      drawRoundedBadge(ctx, w, h, 3.2, '#f4c528', '#1d222c');
      textColor = '#12161f';
      break;
    }
    case 'fr-red':
    case 'ch-red':
    case 'pl-red':
    case 'es-red':
    case 'nz-red':
    case 'cn-nat': {
      drawRoundedBadge(ctx, w, h, 3.2, '#c82333', '#ffffff');
      break;
    }
    case 'gb-motorway':
    case 'es-blue':
    case 'it-blue':
    case 'ua-blue':
    case 'ru-blue': {
      drawRoundedBadge(ctx, w, h, 3.2, '#1458a8', '#ffffff');
      break;
    }
    case 'gb-primary':
    case 'au-green': {
      drawRoundedBadge(ctx, w, h, 3.2, '#0b663c', kind === 'au-green' ? '#f5cf3d' : '#ffffff');
      textColor = '#f7d84a';
      break;
    }
    case 'it-auto': {
      drawOctagon(ctx, w, h);
      ctx.fillStyle = '#0e7a44';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.15;
      ctx.fill();
      ctx.stroke();
      break;
    }
    case 'jp-exp': {
      drawRoundedBadge(ctx, w, h, 4.5, '#0c7c48', '#ffffff');
      break;
    }
    case 'jp-nat': {
      drawInvertedTriangle(ctx, w, h);
      ctx.fillStyle = '#1358a8';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.2;
      ctx.fill();
      ctx.stroke();
      textY = 9.8;
      fontSize = Math.min(fontSize, 8.8);
      break;
    }
    case 'cn-exp': {
      drawRoundedBadge(ctx, w, h, 3.5, '#0d7846', '#ffffff');
      ctx.fillStyle = '#c82333';
      ctx.beginPath();
      ctx.roundRect(1.3, 1.3, w - 2.6, 5.2, [2.5, 2.5, 0, 0]);
      ctx.fill();
      textY = 14.8;
      fontSize = Math.min(fontSize, 9.2);
      break;
    }
    case 'generic-motorway': {
      drawRoundedBadge(ctx, w, h, 4, '#1b5eb0', '#ffffff');
      break;
    }
    case 'generic-trunk': {
      drawRoundedBadge(ctx, w, h, 4, '#0f7848', '#ffffff');
      break;
    }
    default: {
      drawRoundedBadge(
        ctx,
        w,
        h,
        4.2,
        dark ? '#232c3b' : '#ffffff',
        dark ? 'rgba(210,224,245,0.45)' : 'rgba(35,48,70,0.55)',
      );
      textColor = dark ? '#edf2fa' : '#1b2433';
      break;
    }
  }

  ctx.fillStyle = textColor;
  ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, w * 0.5, textY, w - 5);
  return board;
}
