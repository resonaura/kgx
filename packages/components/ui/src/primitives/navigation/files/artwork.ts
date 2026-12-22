/* SPDX-License-Identifier: Apache-2.0. */
// Only numeric paint channels and a renderer-generated identifier enter the SVG.
export function folderArtwork(id: string, rgb: readonly number[], filled: boolean) {
  const tone = (amount: number) =>
    'rgb(' +
    rgb
      .map((c) => Math.round(255 * (amount > 0 ? c + (1 - c) * amount : c * (1 + amount))))
      .join(',') +
    ')';
  const gradient = (name: string, stops: readonly (readonly [number, number])[]) =>
    '<linearGradient id="' +
    id +
    name +
    '" x1="0" x2="0" y1="0" y2="1">' +
    stops
      .map(([offset, value]) => '<stop offset="' + offset + '" stop-color="' + tone(value) + '"/>')
      .join('') +
    '</linearGradient>';
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 500 400" width="100%" height="100%"><defs>' +
    gradient('tab', [
      [0, 0.28],
      [0.04, -0.04],
      [0.18, -0.16],
      [1, -0.35],
    ]) +
    gradient('face', [
      [0, 0.44],
      [0.027, 0.24],
      [0.28, -0.025],
      [0.97, -0.135],
      [1, -0.19],
    ]) +
    '</defs><path fill="url(#' +
    id +
    'tab)" d="M0 212V37Q0 0 37 0H139C174 0 166 36 204 36H463Q500 36 500 73V212Z"/>' +
    (filled ? '<rect x="16" y="52" width="468" height="98" rx="18" fill="#fff"/>' : '') +
    '<path fill="url(#' +
    id +
    'face)" d="M0 110Q0 72 38 72H462Q500 72 500 110V362Q500 400 462 400H38Q0 400 0 362Z"/></svg>'
  );
}
