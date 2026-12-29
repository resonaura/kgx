/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Shot } from '../../media/shot.js';
import type { PhotoKind } from './types.js';

const SCREENSHOT =
  /screen[ _-]?shot|снимок экрана|скриншот|знімок екрана|bildschirmfoto|captura de (pantalla|tela)|capture d.écran|zrzut ekranu|スクリーンショット|스크린샷|截屏|截圖|螢幕快照/i;
const RECORDING =
  /screen[ _-]?record|запись экрана|запис екрана|bildschirmaufnahme|grabaci.n de pantalla|enregistrement d.écran|gravação de tela|画面収録|화면 기록|录屏|螢幕錄製/i;

interface Known {
  readonly filename: string;
  readonly mediaType: 'image' | 'video';
  readonly width?: number;
  readonly height?: number;
  readonly shot: Shot | null;
  /** A film that was taken with it, of the same name. */
  readonly moves: boolean;
}

/** What a photo is, by what the camera wrote, its shape and its name. */
export function kindsOf(photo: Known): ReadonlySet<PhotoKind> {
  const out = new Set<PhotoKind>();
  const { filename, mediaType, width = 0, height = 0, shot } = photo;
  if (mediaType === 'video') {
    out.add(RECORDING.test(filename) ? 'recording' : 'video');
    return out;
  }
  if (SCREENSHOT.test(filename)) out.add('screenshot');
  if (photo.moves) out.add('live');
  const lens = `${shot?.lens ?? ''}`.toLowerCase();
  if (/\bfront\b|truedepth|selfie/.test(lens)) out.add('selfie');
  if (shot?.scene === 'portrait') out.add('portrait');
  const long = Math.max(width, height) / Math.max(1, Math.min(width, height));
  if (shot?.scene === 'panorama' || (long >= 2.4 && !out.has('screenshot') && height > 0))
    out.add('panorama');
  return out;
}
