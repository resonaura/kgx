/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { renderSamplePhotoPng, type SamplePhotoScene } from '../../media/png.js';
import type { Attachment } from '../library/types.js';

const encoder = new TextEncoder();

/** A PDF of one page with lines of text. */
function pageWith(lines: readonly string[]): Uint8Array {
  const text = lines
    .map((line, at) => {
      const [font, size] = at === 0 ? ['F2', 22] : ['F1', 11];
      const words = line.replaceAll(/([\\()])/g, String.raw`\$1`);
      return `BT /${font} ${size} Tf 64 ${770 - (at === 0 ? 0 : 24) - at * 20} Td (${words}) Tj ET`;
    })
    .join('\n');
  const parts = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let out = '%PDF-1.4\n';
  const places: number[] = [];
  for (const [at, part] of parts.entries()) {
    places.push(out.length);
    out += `${at + 1} 0 obj\n${part}\nendobj\n`;
  }
  const table = out.length;
  const rows = places.map((place) => `${String(place).padStart(10, '0')} 00000 n \n`).join('');
  out += `xref\n0 ${parts.length + 1}\n0000000000 65535 f \n${rows}trailer\n<< /Size ${parts.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`;
  return encoder.encode(out);
}

interface Sample {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly make: () => Uint8Array;
}
const picture = (name: string, scene: SamplePhotoScene, size: number, width = 960): Sample => ({
  name,
  type: 'image/png',
  size,
  make: () => renderSamplePhotoPng(scene, width, Math.round((width * 2) / 3)),
});

const FILES: Readonly<Record<string, Sample>> = {
  coast: picture('coast.png', 'yuzu-coast', 1_180_000),
  mist: picture('mist.png', 'alpine-mist', 1_040_000),
  dunes: picture('dunes.png', 'golden-dunes', 990_000),
  dusk: picture('dusk.png', 'kyoto-dusk', 420_000, 640),
  leaves: picture('leaves.png', 'botanical-yuzu', 460_000, 640),
  plan: {
    name: 'Studio Floor Plan.pdf',
    type: 'application/pdf',
    size: 1300,
    make: () =>
      pageWith([
        'Studio floor plan, second draft',
        'Main room 6.4 x 8.2 m, north light',
        'Workshop 4.1 x 5.0 m, with a sink',
        'Kitchen 3.0 x 3.6 m',
        'The wall between the workshop and the main room stays.',
      ]),
  },
  invoice: {
    name: 'Invoice 2041.pdf',
    type: 'application/pdf',
    size: 1250,
    make: () =>
      pageWith([
        'Invoice 2041',
        'Paper & Pine, stationery',
        'Dot notebook A5, 3 pieces: 36.00',
        'Brass pen: 24.00',
        'Delivery: 4.50',
        'Total: 64.50',
      ]),
  },
  budget: {
    name: 'Budget.csv',
    type: 'text/csv',
    size: 120,
    make: () =>
      encoder.encode(
        'Part,Planned,Spent\nPaint and wood,1200,860\nLamps,640,710\nDesks,2100,0\nPlants,180,95\n',
      ),
  },
};

export const sampleFile = (key: keyof typeof FILES & string, inside = false): Attachment => {
  const { name = key, type = '', size = 0 } = FILES[key] ?? {};
  return { id: `sample-${key}`, name, type, size, inside: inside ? `${key}@yuzu` : null };
};
/** The bytes of a file that came with the first messages; null for any other. */
export const sampleBytes = (id: string): Uint8Array | null =>
  FILES[id.replace(/^sample-/, '')]?.make() ?? null;
