/* SPDX-License-Identifier: Apache-2.0. */
import { folderArtwork } from './artwork.js';

/** Coordinates are shared with the original 5:4 cover so badges scale with every silhouette.
 * Only the local id and resolved numeric paint channels are interpolated into markup. */
export function coverArtwork(
  kind: unknown,
  id: string,
  rgb: readonly number[],
  filled: boolean,
  dark: boolean,
) {
  const shade = (t: number) =>
    'rgb(' +
    rgb.map((c) => Math.round(255 * (t < 0 ? c * (1 + t) : c + (1 - c) * t))).join(',') +
    ')';
  const svg = (drawing: string) =>
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400" width="100%" height="100%">' +
    drawing +
    '</svg>';
  const face = shade(dark ? 0.09 : 0);
  const edge = shade(-0.52);
  const paper = filled ? '<rect x="40" y="72" width="420" height="215" rx="8" fill="#fff"/>' : '';
  const gradient = (stops: readonly [number, number][]) =>
    '<defs><linearGradient id="' +
    id +
    '" x1="0" y1="0" x2="0" y2="1">' +
    stops
      .map(([pos, value]) => '<stop offset="' + pos + '" stop-color="' + shade(value) + '"/>')
      .join('') +
    '</linearGradient></defs>';
  switch (kind) {
    case 'pixel':
      return svg(
        '<path fill="' +
          edge +
          '" d="M0 25H25V0H175V25H200V50H475V75H500V375H475V400H25V375H0Z"/>' +
          '<path fill="' +
          shade(-0.17) +
          '" d="M25 25H150V50H175V75H475V350H25Z"/>' +
          (filled ? '<path fill="#fff" d="M50 75H450V250H50Z"/>' : '') +
          '<path fill="' +
          edge +
          '" d="M0 125H25V100H475V125H500V375H0Z"/>' +
          '<path fill="' +
          face +
          '" d="M25 125H475V375H25Z"/>' +
          '<path fill="' +
          shade(0.72) +
          '" d="M25 125H475V150H50V350H25Z"/>' +
          '<path fill="' +
          shade(-0.25) +
          '" d="M450 150H475V375H25V350H450Z"/>',
      );
    case 'tabbed':
      return svg(
        gradient([
          [0, 0.66],
          [0.16, 0.32],
          [0.7, 0.02],
          [1, -0.13],
        ]) +
          '<path fill="' +
          shade(-0.15) +
          '" stroke="' +
          edge +
          '" stroke-width="9" d="M12 355V36Q12 9 40 9H158Q176 9 188 25L207 51H454Q472 51 472 76V354Z"/>' +
          '<path fill="' +
          shade(0.45) +
          '" d="M22 35Q22 18 39 18H159L181 43H22Z"/>' +
          paper +
          '<path stroke="' +
          shade(-0.35) +
          '" stroke-width="9" fill="url(#' +
          id +
          ')" d="M11 139Q11 111 38 111H191L219 88H467Q493 88 489 120L461 361Q458 392 427 392H43Q11 392 11 363Z"/>' +
          '<path fill="none" stroke="' +
          shade(0.8) +
          '" stroke-width="9" d="M24 341V140Q24 124 47 124H195L225 101H465"/>',
      );
    case 'perspective':
      return svg(
        gradient([
          [0, 0.65],
          [0.45, 0.2],
          [0.48, 0.14],
          [1, -0.12],
        ]) +
          '<path fill="' +
          shade(-0.09) +
          '" stroke="' +
          edge +
          '" stroke-width="6" d="M31 20L165 5L196 37L439 66L425 332L40 391Z"/>' +
          '<path fill="' +
          shade(0.48) +
          '" d="M37 25L161 12L185 42L45 54Z"/>' +
          (filled
            ? '<path fill="#eef7ff" stroke="#bbcadd" stroke-width="5" d="M65 67L408 85L394 344L68 363Z"/><path fill="#fff" d="M78 84H448L420 329L78 370Z"/>'
            : '') +
          '<path fill="url(#' +
          id +
          ')" stroke="' +
          shade(-0.35) +
          '" stroke-width="7" d="M44 142L485 101L443 350L40 392Z"/>' +
          '<path fill="none" stroke="' +
          shade(0.76) +
          '" stroke-width="7" d="M52 366L54 151L472 112"/>',
      );
    case 'tile':
      return svg(
        '<path fill="' +
          shade(-0.22) +
          '" d="M0 0H172L220 50H500V400H0Z"/>' +
          paper +
          '<path fill="' +
          face +
          '" d="M0 112H500V400H0Z"/>',
      );
    case 'soft':
      return svg(
        '<path fill="' +
          shade(-0.23) +
          '" d="M0 84Q0 12 72 12H138C196 12 191 60 252 60H428Q500 60 500 132V306H0Z"/>' +
          (filled ? '<rect fill="#fff" x="30" y="84" width="440" height="162" rx="42"/>' : '') +
          '<rect fill="' +
          face +
          '" y="120" width="500" height="268" rx="64"/>',
      );
    case 'outline':
      return svg(
        '<path fill="none" stroke="' +
          face +
          '" stroke-width="24" d="M16 384V16H170L224 70H484V384ZM16 142H484"/>' +
          (filled ? '<path fill="' + face + '" d="M76 196H340V220H76ZM76 260H260V284H76Z"/>' : ''),
      );
    default:
      return folderArtwork(id, rgb, filled);
  }
}
