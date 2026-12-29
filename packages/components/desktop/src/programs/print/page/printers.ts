/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FoundPrinter, PaperId, Printer, Supply } from '../../../core/printing.js';

const OFFICE: readonly PaperId[] = [
  'iso_a4_210x297mm',
  'iso_a5_148x210mm',
  'jis_b5_182x257mm',
  'na_letter_8.5x11in',
  'na_legal_8.5x14in',
];
const PHOTO: readonly PaperId[] = [
  'iso_a4_210x297mm',
  'iso_a3_297x420mm',
  'iso_a6_105x148mm',
  'na_letter_8.5x11in',
  'na_ledger_11x17in',
  'na_index-4x6_4x6in',
  'na_5x7_5x7in',
];
const black = (level: number): Supply => ({ name: 'Black', hue: 'black', level });
const inks = (cyan: number, magenta: number, yellow: number, last: number): readonly Supply[] => [
  { name: 'Cyan', hue: 'cyan', level: cyan },
  { name: 'Magenta', hue: 'magenta', level: magenta },
  { name: 'Yellow', hue: 'yellow', level: yellow },
  black(last),
];

const SHARED = { state: 'idle', virtual: true, standard: false } as const;
/** Printers that stand nowhere, to see how printing works on a page. */
export const PRINTERS: readonly Printer[] = [
  {
    ...SHARED,
    id: 'laser',
    name: 'Office Laser',
    model: 'Yuzu LaserPro 400',
    place: 'Office, 2nd floor',
    address: 'ipps://laser.local:631/ipp/print',
    kind: 'laser',
    standard: true,
    color: false,
    duplex: true,
    papers: OFFICE,
    supplies: [black(68)],
  },
  {
    ...SHARED,
    id: 'inkjet',
    name: 'Studio Color',
    model: 'Yuzu ColorJet 8100',
    place: 'Studio',
    address: 'ipps://color.local:631/ipp/print',
    kind: 'inkjet',
    color: true,
    duplex: true,
    papers: PHOTO,
    supplies: inks(74, 41, 12, 86),
  },
];

/** Others that can be found and added. */
export const NEAR: readonly Printer[] = [
  {
    ...SHARED,
    id: 'pocket',
    name: 'Pocket Photo',
    model: 'Yuzu PhotoMini 200',
    place: 'Living Room',
    address: 'ipps://pocket.local:631/ipp/print',
    kind: 'inkjet',
    color: true,
    duplex: false,
    papers: ['na_index-4x6_4x6in', 'iso_a6_105x148mm', 'na_5x7_5x7in'],
    supplies: inks(92, 88, 90, 95),
  },
  {
    ...SHARED,
    id: 'library',
    name: 'Library Laser',
    model: 'Yuzu LaserPro 700 Color',
    place: 'Library',
    address: 'ipps://library.local:631/ipp/print',
    kind: 'laser',
    color: true,
    duplex: true,
    papers: [...OFFICE, 'iso_a3_297x420mm', 'na_ledger_11x17in'],
    supplies: inks(55, 60, 48, 33),
  },
];
export const foundOf = ({ name, model, address }: Printer): FoundPrinter => ({
  name,
  model,
  address,
});
