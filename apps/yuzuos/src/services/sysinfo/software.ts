/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { hostname, release, uptime, userInfo } from 'node:os';
import { join } from 'node:path';
import {
  date,
  fact,
  NOTHING_FOUND,
  phrase,
  single,
  type InfoItem,
  type InfoTable,
  type LogReport,
} from '@kgx/desktop/programs';
import type { Program } from '@kgx/yuzu-registry';
import { isMissing } from '../logs/run.js';
import { pairs, perhaps, type Ask, type Files } from './read.js';

export async function overview(files: Files, version: string): Promise<InfoTable> {
  const system = pairs((await files.text('etc/os-release')) ?? '', '=');
  const base = system.get('PRETTY_NAME')?.replace(/^"|"$/g, '');
  const efi = (await files.list('sys/firmware/efi')).length > 0;
  const vars = await files.list('sys/firmware/efi/efivars');
  const secure = vars.find((name) => name.startsWith('SecureBoot-'));
  // Four bytes of what kind it is stand before the one that counts.
  const told = secure && (await files.bytes('sys/firmware/efi/efivars', secure));
  const command = (await files.text('proc/cmdline')) ?? '';
  const minutes = Math.floor(uptime() / 60);
  return single(phrase('System Software Overview'), [
    ...fact('System Version', `YuzuOS ${version}`),
    ...fact('Runs On', base),
    ...fact('Kernel Version', `Linux ${release()}`),
    ...fact('Boot Volume', /\broot=(\S+)/.exec(command)?.[1]),
    ...fact('Boot Mode', efi ? 'UEFI' : 'BIOS'),
    ...fact('Secure Boot', told ? told[4] === 1 : undefined),
    ...fact('Computer Name', hostname()),
    ...fact('User Name', userInfo().username),
    ...fact('Time since boot', `${Math.floor(minutes / 60)} h ${minutes % 60} min`),
  ]);
}

/** What did not start, and how long the start took. */
export async function diagnostics(ask: Ask): Promise<InfoTable> {
  const failed = await ask('systemctl', ['--failed', '--plain', '--no-legend', '--no-pager']);
  const took = await perhaps(ask('systemd-analyze', ['time']));
  const units = failed
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter(([unit]) => unit);
  const [, all] = / = ([^\n]+?)\s*$/m.exec(took) ?? [];
  return {
    items: [
      {
        id: 'start',
        name: phrase('Diagnostics'),
        facts: [
          ...fact('Last Run', date(Date.now() - uptime() * 1000)),
          ...fact('Startup Time', all),
          ...fact('Status', phrase(units.length === 0 ? 'All services work.' : 'Failed Services')),
        ],
      },
      ...units.map(([unit = '', , , , ...words]): InfoItem => ({
        id: unit,
        name: unit,
        depth: 1,
        facts: [
          ...fact('Status', phrase('Failed Services')),
          ...fact('Description', words.join(' ')),
        ],
      })),
    ],
  };
}

const ORIGINS: Readonly<Record<Program['origin'], string>> = {
  system: 'YuzuOS',
  bundle: 'Yuzu',
  image: 'AppImage',
  flatpak: 'Flatpak',
  package: 'Linux',
  entry: 'Desktop Entry',
};
export const applications = (programs: readonly Program[]): InfoTable => ({
  columns: [
    { id: 'version', label: 'Version', width: 100 },
    { id: 'from', label: 'Obtained from', width: 110 },
    { id: 'kind', label: 'Kind', width: 100 },
    { id: 'modified', label: 'Last Modified', width: 170 },
  ],
  items: programs.map((program): InfoItem => {
    const { id, name, version, origin, modified, path, categories } = program;
    const from =
      origin === 'system' ? 'YuzuOS' : origin === 'flatpak' ? 'Flathub' : phrase('Unknown');
    const time = date(modified) ?? '—';
    return {
      id: `${id} ${path}`,
      name,
      cells: { version: version ?? '—', from, kind: ORIGINS[origin], modified: time },
      facts: [
        ...fact('Version', version),
        ...fact('Obtained from', from),
        ...fact('Kind', ORIGINS[origin]),
        ...fact('Last Modified', time),
        ...fact('Identifier', id),
        ...fact('Categories', categories.join(', ')),
        ...fact('Location', path),
        ...fact('Size', program.size === undefined ? undefined : { bytes: program.size }),
      ],
    };
  }),
});

/** The modules of the kernel that are loaded. */
export async function extensions(files: Files): Promise<InfoTable> {
  const items = ((await files.text('proc/modules')) ?? '')
    .split('\n')
    .flatMap((line): readonly InfoItem[] => {
      const [name, size, , users = ''] = line.split(' ');
      if (!name) return [];
      const used = users.split(',').filter((one) => one && one !== '-');
      return [
        {
          id: name,
          name,
          cells: { size: { bytes: Number(size) }, used: used.length ? used.join(', ') : '—' },
          facts: [
            ...fact('Name', name),
            ...fact('Size', { bytes: Number(size) }),
            ...fact('Dependencies', used.join(', ')),
          ],
        },
      ];
    });
  const versions = await Promise.all(
    items.map(({ id }) => files.text('sys/module', id, 'version')),
  );
  return items.length === 0
    ? NOTHING_FOUND
    : {
        columns: [
          { id: 'size', label: 'Size', width: 90 },
          { id: 'used', label: 'Dependencies', width: 240 },
        ],
        items: items
          .map((item, at) => ({
            ...item,
            facts: [...item.facts, ...fact('Version', versions[at]), ...fact('Loaded', true)],
          }))
          .toSorted((a, b) => a.id.localeCompare(b.id)),
      };
}

/** `fc-list : family style file fontversion fontformat` with a line of its own for each face. */
export const FONTS = '%{family[0]}\t%{style[0]}\t%{fontformat}\t%{fontversion}\t%{file}\n';
export function fontFaces(text: string): InfoTable {
  const items = text.split('\n').flatMap((line, at): readonly InfoItem[] => {
    const [family, style = '', kind = '', version = '', file = ''] = line.split('\t');
    if (!family) return [];
    return [
      {
        id: `${at} ${file}`,
        name: style ? `${family} ${style}` : family,
        cells: { family, kind },
        facts: [
          ...fact('Family', family),
          ...fact('Style', style),
          ...fact('Kind', kind),
          // Fontconfig has it in 65536ths.
          ...fact('Version', Number(version) ? (Number(version) / 65_536).toFixed(3) : undefined),
          ...fact('Location', file),
        ],
      },
    ];
  });
  return {
    columns: [
      { id: 'family', label: 'Family', width: 200 },
      { id: 'kind', label: 'Kind', width: 100 },
    ],
    items: items.toSorted((a, b) => String(a.name).localeCompare(String(b.name))),
  };
}

/** The libraries that programs share, as the loader knows them. */
export function libraries(text: string): InfoTable {
  const items = new Map<string, InfoItem>();
  for (const line of text.split('\n')) {
    const [, name, kind = '', path = ''] = /^\s+(\S+) \(([^)]*)\) => (\S+)/.exec(line) ?? [];
    if (!name || items.has(path)) continue;
    const version = /\.so\.([\d.]+)$/.exec(name)?.[1];
    items.set(path, {
      id: path,
      name,
      cells: { version: version ?? '—', path },
      facts: [...fact('Version', version), ...fact('Kind', kind), ...fact('Location', path)],
    });
  }
  return {
    columns: [
      { id: 'version', label: 'Version', width: 90 },
      { id: 'path', label: 'Location', width: 260 },
    ],
    items: [...items.values()].toSorted((a, b) => String(a.name).localeCompare(String(b.name))),
  };
}

const PACKAGES = '%{NAME}\t%{VERSION}-%{RELEASE}\t%{INSTALLTIME}\t%{VENDOR}\t%{SUMMARY}\n';
const DEB = '${Package}\t${Version}\t\t${Maintainer}\t${binary:Summary}\n';
export function packages(text: string): InfoTable {
  const items = text.split('\n').flatMap((line): readonly InfoItem[] => {
    const [name, version = '', seconds = '', source = '', summary = ''] = line.split('\t');
    if (!name) return [];
    const time = seconds ? date(Number(seconds) * 1000) : undefined;
    return [
      {
        id: `${name} ${version}`,
        name,
        cells: { version, source, time: time ?? '—' },
        facts: [
          ...fact('Version', version),
          ...fact('Source', source),
          ...fact('Install Date', time),
          ...fact('Description', summary),
        ],
      },
    ];
  });
  const when = ({ cells }: InfoItem): number => {
    const time = cells?.['time'];
    return typeof time === 'object' && 'date' in time ? time.date : 0;
  };
  return {
    columns: [
      { id: 'version', label: 'Version', width: 130 },
      { id: 'source', label: 'Source', width: 130 },
      { id: 'time', label: 'Install Date', width: 170 },
    ],
    items: items.toSorted((a, b) => when(b) - when(a)),
  };
}
export async function installations(ask: Ask): Promise<InfoTable> {
  try {
    return packages(await ask('rpm', ['-qa', '--qf', PACKAGES]));
  } catch (error) {
    if (!isMissing(error)) throw error;
    return packages(await ask('dpkg-query', ['-W', '-f', DEB]));
  }
}

export const logs = (reports: readonly LogReport[]): InfoTable => ({
  columns: [
    { id: 'size', label: 'Size', width: 100 },
    { id: 'time', label: 'Last Modified', width: 170 },
  ],
  items: reports.map((report): InfoItem => {
    const time = date(report.time) ?? '—';
    const size = report.bytes === undefined ? '—' : { bytes: report.bytes };
    return {
      id: report.id,
      name: report.name,
      cells: { size, time },
      facts: [
        ...fact('Process', report.process),
        ...fact('Size', size),
        ...fact('Last Modified', time),
        ...fact('Location', report.path),
      ],
    };
  }),
});

/** What begins with the session: entries of autostart, and services of the person that are on. */
export async function startup(files: Files, ask: Ask, config: string): Promise<InfoTable> {
  const items = new Map<string, InfoItem>();
  // The one of the person counts before that of the system with the same name.
  for (const folder of [join(config, 'autostart'), '/etc/xdg/autostart'])
    for (const file of await files.list(folder)) {
      if (!file.endsWith('.desktop') || items.has(file)) continue;
      const of = pairs((await files.text(folder, file)) ?? '', '=');
      const on = of.get('Hidden') !== 'true' && of.get('X-GNOME-Autostart-enabled') !== 'false';
      items.set(file, {
        id: file,
        name: of.get('Name') ?? file,
        cells: { on: phrase(on ? 'Yes' : 'No'), kind: 'XDG' },
        facts: [
          ...fact('Description', of.get('Comment')),
          ...fact('Enabled', on),
          ...fact('Command', of.get('Exec')),
          ...fact('Location', join(folder, file)),
        ],
      });
    }
  const units = await perhaps(
    ask('systemctl', [
      '--user',
      'list-unit-files',
      '--state=enabled',
      '--plain',
      '--no-legend',
      '--no-pager',
    ]),
  );
  for (const line of units.split('\n')) {
    const [unit, state] = line.trim().split(/\s+/);
    if (!unit) continue;
    items.set(unit, {
      id: unit,
      name: unit,
      cells: { on: phrase('Yes'), kind: 'systemd' },
      facts: [...fact('Kind', 'systemd'), ...fact('Enabled', true), ...fact('Status', state)],
    });
  }
  return items.size === 0
    ? NOTHING_FOUND
    : {
        columns: [
          { id: 'on', label: 'Enabled', width: 90 },
          { id: 'kind', label: 'Kind', width: 100 },
        ],
        items: [...items.values()],
      };
}
