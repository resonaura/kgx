/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import type { LogPort } from '../../../core/log/types.js';
import type { AppsState, BatteryPort, Port } from '../../../core/ports.js';
import type { PrintingPort } from '../../../core/printing.js';
import type { StoragePort } from '../../../core/storage.js';
import { phrase } from '../../../locale/phrase.js';
import { KIND_NAMES } from '../../console/names.js';
import { PRINTER_STATES } from '../../print/names.js';
import { routes } from '../../../settings/navigation.js';
import {
  date,
  fact,
  own,
  NOT_TOLD,
  NOTHING_FOUND,
  single,
  type InfoItem,
  type InfoTable,
  type SectionId,
  type SystemInfoPort,
} from '../model.js';
import { MODEL_NAMES } from '../names.js';
import { printersTable, storageTable } from '../tables.js';
import { call, listAt, numberAt, part, textAt } from './ask.js';
import { audio, bluetooth, camera, diagnostics, memory, network, usb } from './devices.js';
import { graphics } from './graphics.js';

export interface PageParts {
  readonly version: string;
  readonly storage: StoragePort;
  readonly printing: PrintingPort;
  readonly logs: LogPort;
  /** Known once the desktop is there. */
  readonly system: () =>
    { readonly apps: Port<AppsState>; readonly battery: BatteryPort } | undefined;
}

interface Browser {
  readonly name: string | undefined;
  readonly platform: string | undefined;
  readonly chip: string | undefined;
}
/** Chrome and its relatives tell it when they are asked; of others only the old line is known. */
async function browser(): Promise<Browser> {
  const data = part(navigator, 'userAgentData');
  const more = await call(data, 'getHighEntropyValues', [
    'architecture',
    'bitness',
    'platformVersion',
    'fullVersionList',
  ]);
  const brands = listAt(more, 'fullVersionList')
    .map((one) => [textAt(one, 'brand') ?? '', textAt(one, 'version') ?? ''] as const)
    .filter(([name]) => !/not.?a.?brand/i.test(name));
  const [brand] = brands.toSorted(
    (a, b) => Number(a[0] === 'Chromium') - Number(b[0] === 'Chromium'),
  );
  const line = /(Firefox|Version|Edg|Chrome)\/([\d.]+)/.exec(navigator.userAgent);
  const platform = [textAt(more, 'platform'), textAt(more, 'platformVersion')];
  const chip = [textAt(more, 'architecture'), textAt(more, 'bitness')];
  return {
    name: brand
      ? brand.join(' ')
      : line
        ? `${line[1] === 'Version' ? 'Safari' : line[1]} ${line[2]}`
        : undefined,
    platform: platform[0] ? platform.join(' ').trim() : navigator.platform || undefined,
    chip: chip[0] ? `${chip[0]} ${chip[1] ? `${chip[1]} bit` : ''}`.trim() : undefined,
  };
}

function accessibility(): InfoTable {
  const on = (query: string) => matchMedia(query).matches;
  return single(phrase('Accessibility Information'), [
    ...fact('Reduce Motion', on('(prefers-reduced-motion: reduce)')),
    ...fact('Reduce Transparency', on('(prefers-reduced-transparency: reduce)')),
    ...fact('Increase Contrast', on('(prefers-contrast: more)')),
    ...fact('Forced Colors', on('(forced-colors: active)')),
    ...fact('Dark Appearance', on('(prefers-color-scheme: dark)')),
  ]);
}

/** The faces that this page has loaded, each family with its weights. */
function fonts(): InfoTable {
  const families = new Map<string, FontFace[]>();
  for (const face of document.fonts) {
    const name = face.family.replace(/^["']|["']$/g, '');
    families.set(name, [...(families.get(name) ?? []), face]);
  }
  const items = [...families].map(([name, faces]): InfoItem => {
    const ready = faces.some(({ status }) => status === 'loaded');
    return {
      id: name,
      name,
      cells: { kind: 'WOFF2', loaded: phrase(ready ? 'Yes' : 'No') },
      facts: [
        ...fact('Family', name),
        ...fact('Loaded', ready),
        ...fact('Typefaces', faces.length),
        ...fact('Weight', [...new Set(faces.map(({ weight }) => weight))].join(', ')),
        ...fact('Style', [...new Set(faces.map(({ style }) => style))].join(', ')),
      ],
    };
  });
  return {
    columns: [
      { id: 'kind', label: 'Kind', width: 90 },
      { id: 'loaded', label: 'Loaded', width: 90 },
    ],
    items: items.toSorted((a, b) => a.id.localeCompare(b.id)),
  };
}

function extensions(): InfoTable {
  const items = [...navigator.plugins].map((one): InfoItem => ({
    id: one.name,
    name: one.name,
    facts: [
      ...fact('Description', one.description),
      ...fact('Location', one.filename),
      ...fact('Kind', [...one].map(({ type }) => type).join(', ')),
    ],
  }));
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

/** All that a page can truly tell of the computer that it is on and of the system in it. */
export function pageInfo({ version, storage, printing, logs, system }: PageParts): SystemInfoPort {
  const overview = async (): Promise<InfoTable> => {
    const { chip, platform, name } = await browser();
    const battery = system()?.battery.state().available ?? false;
    const all = numberAt(navigator, 'deviceMemory');
    return single(phrase('Hardware Overview'), [
      ...fact('Model Name', MODEL_NAMES[battery ? 'laptop' : 'all-in-one']),
      ...fact('Chip', chip),
      ...fact('Total Number of Cores', navigator.hardwareConcurrency),
      ...fact('Memory', all === undefined ? undefined : `≈ ${all} GB`),
      ...fact('Computer', platform),
      ...fact('Browser', name),
    ]);
  };
  const software = async (): Promise<InfoTable> => {
    const { name, platform } = await browser();
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return single(phrase('System Software Overview'), [
      ...fact('System Version', `YuzuOS ${version}`),
      ...fact('Browser', name),
      ...fact('Runs On', platform),
      ...fact('Computer Name', location.hostname),
      ...fact('Languages', navigator.languages.join(', ')),
      ...fact('Time Zone', timeZone),
      ...fact('Time since boot', `${Math.round(performance.now() / 60_000)} min`),
    ]);
  };
  const applications = (): InfoTable => {
    const installed = system()?.apps.state().installed ?? [];
    return {
      columns: [
        { id: 'version', label: 'Version', width: 110 },
        { id: 'from', label: 'Obtained from', width: 110 },
        { id: 'kind', label: 'Kind', width: 100 },
      ],
      items: installed.map(({ id, name, categories = [] }): InfoItem => ({
        id,
        name,
        cells: { version, from: 'YuzuOS', kind: 'KazumiGX' },
        facts: [
          ...fact('Version', version),
          ...fact('Obtained from', 'YuzuOS'),
          ...fact('Kind', 'KazumiGX'),
          ...fact('Identifier', id),
          ...fact('Categories', categories.join(', ')),
        ],
      })),
    };
  };
  const power = (): InfoTable => {
    const state = system()?.battery.state();
    if (!state?.available) return NOTHING_FOUND;
    return single(phrase('Battery Information'), [
      ...fact('State of Charge', `${Math.round(state.level)} %`),
      ...fact('Charging', state.charging),
      ...fact('Connected to Power', state.plugged),
      ...fact(
        'Time Left',
        state.minutes === undefined ? undefined : `${Math.round(state.minutes)} min`,
      ),
    ]);
  };
  const written = async (): Promise<InfoTable> => {
    const list = await logs.reports();
    return {
      columns: [
        { id: 'kind', label: 'Kind', width: 150 },
        { id: 'time', label: 'Last Modified', width: 170 },
      ],
      items: list.map((report): InfoItem => {
        const time = date(report.time) ?? '';
        return {
          id: report.id,
          name: report.name,
          cells: { kind: phrase(KIND_NAMES[report.kind]), time },
          facts: [
            ...fact('Kind', phrase(KIND_NAMES[report.kind])),
            ...fact('Process', report.process),
            ...fact('Last Modified', time),
            ...fact('Size', report.bytes === undefined ? undefined : { bytes: report.bytes }),
          ],
        };
      }),
    };
  };
  const read: Readonly<Record<SectionId, () => InfoTable | Promise<InfoTable>>> = {
    overview,
    audio,
    bluetooth,
    camera,
    diagnostics,
    graphics,
    memory,
    storage: async () => {
      await storage.refresh();
      return storageTable(storage.state());
    },
    pci: () => NOT_TOLD,
    power,
    printers: () => printersTable(printing.state(), (state) => phrase(PRINTER_STATES[state])),
    thunderbolt: () => NOT_TOLD,
    usb,
    network,
    firewall: () => NOT_TOLD,
    locations: () => NOT_TOLD,
    volumes: () => NOTHING_FOUND,
    wifi: () => NOT_TOLD,
    software,
    accessibility,
    applications,
    developer: () =>
      single(phrase('Developer Tools'), [
        ...fact('Version', `KazumiGX ${version}`),
        ...own('React', React.version),
        ...fact('Renderer', new URLSearchParams(location.search).get('renderer') ?? 'wasm'),
        ...fact('Page', location.pathname),
      ]),
    extensions,
    fonts,
    frameworks: () => ({
      items: [
        { id: 'kgx', name: 'KazumiGX', facts: fact('Version', version) },
        { id: 'react', name: 'React', facts: fact('Version', React.version) },
      ],
    }),
    installations: () => ({
      items: [
        {
          id: 'yuzu',
          name: 'YuzuOS',
          facts: [
            ...fact('Version', version),
            ...fact('Source', location.origin),
            ...fact('Install Date', date(Date.parse(document.lastModified))),
          ],
        },
      ],
    }),
    logs: written,
    panes: () => ({
      items: routes.map((id): InfoItem => ({
        id,
        name: phrase(id),
        facts: fact('Supported By', 'YuzuOS'),
      })),
    }),
    startup: () => NOTHING_FOUND,
  };
  return { read: async (section) => read[section]() };
}
