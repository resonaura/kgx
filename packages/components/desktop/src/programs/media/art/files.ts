/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { audioMime, mediaKindOf } from '../types.js';

export function fileDesign(name: string) {
  if (audioMime(name)) return 'audio';
  if (/\.(webloc|url|website)$/i.test(name)) return 'web';
  if (/\.(zip|rar|7z|gz|tgz|xz|bz2|tar|zst|iso|dmg)$/i.test(name)) return 'archive';
  if (/\.(csv|tsv|numbers|xlsx?|ods)$/i.test(name)) return 'sheet';
  if (/\.(key|pptx?|odp)$/i.test(name)) return 'slides';
  if (/\.(otf|ttf|woff2?)$/i.test(name)) return 'font';
  if (/\.(rtfd?|docx?|odt|pages|txt|text|md|markdown|log)$/i.test(name)) return 'document';
  const kind = mediaKindOf(name);
  return kind === 'text' ? 'code' : kind;
}
export type FileDesign = ReturnType<typeof fileDesign>;

const enamel = (id: string, start: string, end: string) =>
  '<linearGradient id="' +
  id +
  '" x2="0" y2="1"><stop stop-color="' +
  start +
  '"/><stop offset="1" stop-color="' +
  end +
  '"/></linearGradient>';
const defs =
  '<defs>' +
  '<linearGradient id="paper" x2="0" y2="1"><stop stop-color="#fff"/><stop offset=".25" stop-color="#f9f9f9"/><stop offset="1" stop-color="#ededed"/></linearGradient>' +
  '<linearGradient id="album" x2="0" y2="1"><stop stop-color="#f8f8f8"/><stop offset="1" stop-color="#eee"/></linearGradient>' +
  '<linearGradient id="fold" x1=".85" y1=".1" x2=".12" y2="1"><stop stop-color="#e2e2e2"/><stop offset=".63" stop-color="#fff"/></linearGradient>' +
  '<linearGradient id="stamp" x2="0" y2="1"><stop stop-color="#a2a4a8"/><stop offset="1" stop-color="#b8babd"/></linearGradient>' +
  '<linearGradient id="sky" x2="0" y2="1"><stop stop-color="#008aff"/><stop offset="1" stop-color="#ffe77e"/></linearGradient>' +
  '<linearGradient id="film" x2="0" y2="1"><stop stop-color="#cb67ff"/><stop offset="1" stop-color="#6722ef"/></linearGradient>' +
  enamel('green', '#46e694', '#00a855') +
  enamel('warm', '#ffbc38', '#ff6710') +
  enamel('ruby', '#ff5442', '#dd0622') +
  enamel('blue', '#55bcff', '#0860ef') +
  '</defs>';

const album =
  '<rect x="1" y="2" width="126" height="125" rx="12" fill="#000" opacity=".16"/>' +
  '<rect x="1" y="1" width="126" height="125" rx="12" fill="url(#album)" stroke="#fff" stroke-opacity=".7"/>' +
  '<path fill="#c9c9ca" d="M86 31q4-.8 4 3v47c0 7-4 10-11 11.5-6 1-10-2-10-7 0-4 2.8-7 8-8l6-1.3q2-.5 2-3V51q0-2-2-1.6L58 54.6q-2 .4-2 2.7v30c0 7-4 10-11 11.5-6 1-10-2-10-7 0-4.3 2.8-7 8-8l6-1.3q2-.4 2-3V41q0-3 3-3.6Z"/>';

const page =
  'M24 1H77Q80 1 82 3L109 30Q111 32 111 35V120Q111 126 105 126H24Q17 126 17 119V8Q17 1 24 1Z';
const corner = 'M78 1.2Q80 1 82 3L109 30Q111 32 110.8 34H85Q78 34 78 27Z';
const paper =
  '<path d="' +
  page +
  '" transform="translate(0 1.5)" fill="#000" opacity=".14"/>' +
  '<path d="' +
  page +
  '" fill="url(#paper)" stroke="#ddd" stroke-width=".7"/>' +
  [7, 5, 3, 1]
    .map(
      (width) =>
        '<path d="M78 2V27Q78 35 85 35H110" stroke="#000" opacity=".055" stroke-width="' +
        width +
        '" fill="none"/>',
    )
    .join('') +
  '<path d="' +
  corner +
  '" fill="url(#fold)"/>';

const lines =
  '<path d="M35 79H93M35 87H93M35 95H86M35 103H64" fill="none" stroke="#b8babd" stroke-width="3.4" stroke-linecap="round"/>';
const bars =
  '<rect x="34" y="44" width="25" height="25" rx="4"/><path d="M66 47H93M66 56H93M66 65H84" fill="none" stroke="#babbbd" stroke-width="4" stroke-linecap="round"/>';
const marks: Record<Exclude<FileDesign, 'audio'>, string> = {
  other: '',
  document: bars + lines,
  pdf:
    bars +
    '<path d="M35 78H93M35 85H75" stroke="#c4c5c6" stroke-width="3.5" stroke-linecap="round"/><path fill="none" stroke="url(#ruby)" stroke-width="3.3" stroke-linejoin="round" d="M47 111V96H53A4 4 0 0 1 53 104H47M62 111V96H66C74 96 74 111 66 111ZM78 112V96H88M78 103H86"/>',
  code: '<path d="M49 57L32 72L49 87M79 57L96 72L79 87M70 50L58 94" fill="none" stroke="url(#blue)" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>',
  sheet:
    '<rect x="32" y="47" width="64" height="52" rx="4" fill="url(#green)"/><path d="M32 61H96M32 74H96M32 87H96M49 61V99M73 61V99" stroke="#fff" stroke-width="3"/>',
  slides:
    '<rect x="31" y="46" width="66" height="43" rx="4" fill="url(#warm)"/><path d="M64 89V101M51 102H77" stroke="#abadae" stroke-linecap="round" stroke-width="5"/><path d="M64 53V68H79A15 15 0 1 1 64 53M68 52A14 14 0 0 1 81 65H68Z" fill="white"/>',
  video:
    '<rect x="29" y="47" width="70" height="49" rx="8" fill="url(#film)"/><path d="M57 59Q57 57 59 58L79 70Q81 71.5 79 73L59 85Q57 86 57 84Z" fill="white"/>',
  image:
    '<rect x="29" y="47" width="70" height="50" rx="5" fill="url(#sky)"/><circle cx="78" cy="60" r="7" fill="#fff77d"/><path d="M29 84L48 63L74 97H34Q29 97 29 92" fill="#0bc994"/><path d="M51 97L81 72L99 86V92Q99 97 94 97" fill="#007e71"/>',
  font: '<path fill-rule="evenodd" d="M32 98V95L39 93L60 43H69L89 93L96 95V98H69V95L76 93L71 79H50L45 93L53 95V98ZM52 74H69L61 52Z"/>',
  archive:
    '<rect x="45" y="1" width="25" height="87" fill="#dedee0"/>' +
    Array.from(
      { length: 11 },
      (_, i) =>
        '<rect x="' +
        (i % 2 ? 56 : 48) +
        '" y="' +
        (i * 6 + 1) +
        '" width="11" height="5" rx="1" fill="#929599"/>',
    ).join('') +
    '<path fill-rule="evenodd" fill="#616675" d="M46 69Q46 66 49 66H66Q69 66 69 69L66 81L69 99Q69 104 64 104H51Q46 104 46 99L49 81ZM52 89V99H63V89Z"/>',
  web: '<g fill="none" stroke="#acaeb1" stroke-width="3.6"><circle cx="64" cy="65" r="20"/><ellipse cx="64" cy="65" rx="8" ry="20"/><path d="M44 65H84M47 55Q64 60 81 55M47 75Q64 70 81 75"/></g><path stroke="#b2b4b6" stroke-width="2.3" fill="none" d="M42 97V110M51 97V110M42 103H51M54 98H64M59 98V110M66 98H76M71 98V110M80 110V98H85A3.5 3.5 0 0 1 85 105H80"/>',
};

export function fileSvg(kind: FileDesign) {
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">' +
    defs +
    (kind === 'audio' ? album : paper + '<g fill="url(#stamp)">' + marks[kind] + '</g>') +
    '</svg>'
  );
}

const sources = new Map<FileDesign, string>();
export function fileArt(name: string) {
  const kind = fileDesign(name);
  let url = sources.get(kind);
  if (!url) {
    url = 'data:image/svg+xml,' + encodeURIComponent(fileSvg(kind));
    sources.set(kind, url);
  }
  return url;
}
