/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  fact,
  NOTHING_FOUND,
  phrase,
  printersTable,
  type PrintingPort,
  PRINTER_STATES,
  SETTINGS_PAGES,
  single,
  storageTable,
  type InfoItem,
  type InfoTable,
  type SectionId,
  type SystemInfoPort,
} from '@kgx/desktop/programs';
import type { StoragePort, Wishes } from '@kgx/desktop';
import type { Program } from '@kgx/yuzu-registry';
import { listReports } from '../logs/reports.js';
import * as hardware from './hardware.js';
import * as net from './network.js';
import { ask as run, Files, through, type Ask } from './read.js';
import * as software from './software.js';

export interface InfoParts {
  readonly version: string;
  readonly storage: StoragePort;
  readonly printing: Pick<PrintingPort, 'state'> & { readonly refresh: () => Promise<void> };
  readonly programs: () => Promise<readonly Program[]>;
  readonly wishes: () => Pick<Wishes, 'sight' | 'dark' | 'contrast'>;
  readonly files?: Files;
  readonly ask?: Ask;
}

/** All of the report on a Linux: from the kernel, and from programs where only they know it. */
export function linuxInfo(parts: InfoParts): SystemInfoPort {
  const { version, storage, printing, programs, wishes, files = new Files(), ask = run } = parts;
  const config = process.env.XDG_CONFIG_HOME || join(homedir(), '.config');
  const accessibility = (): InfoTable => {
    const { sight, dark, contrast } = wishes();
    return single(phrase('Accessibility Information'), [
      ...fact('colorFilters', sight.filter.kind !== 'none'),
      ...fact('invertColors', sight.invert !== 'off'),
      ...fact('dimScreen', sight.dim),
      ...fact('Contrast', `${Math.round(contrast * 100)} %`),
      ...fact('Dark Appearance', dark),
    ]);
  };
  const developer = async (): Promise<InfoTable> => {
    const items: InfoItem[] = [
      { id: 'kgx', name: 'KazumiGX', facts: fact('Version', version) },
      { id: 'bun', name: 'Bun', facts: fact('Version', process.versions.bun) },
    ];
    for (const [name, command, args] of [
      ['Git', 'git', ['--version']],
      ['GCC', 'gcc', ['-dumpfullversion']],
      ['Clang', 'clang', ['--version']],
      ['Rust', 'rustc', ['--version']],
      ['Python', 'python3', ['--version']],
      ['Node.js', 'node', ['--version']],
    ] as const) {
      const told = await ask(command, args).catch(() => '');
      const found = /\d+(\.\d+)+/.exec(told)?.[0];
      if (found) items.push({ id: command, name, facts: fact('Version', found) });
    }
    return { items: items.filter(({ facts }) => facts.length > 0) };
  };
  const read: Readonly<Record<SectionId, () => InfoTable | Promise<InfoTable>>> = {
    overview: () => hardware.overview(files),
    audio: () => through('pactl', () => hardware.audio(ask)),
    bluetooth: () => through('bluetoothctl', () => hardware.bluetooth(ask)),
    camera: () => hardware.camera(files),
    diagnostics: () => through('systemctl', () => software.diagnostics(ask)),
    graphics: () => hardware.graphics(files, ask),
    memory: () => hardware.memory(files, ask),
    storage: async () => {
      await storage.refresh();
      return storageTable(storage.state());
    },
    pci: () => through('lspci', async () => hardware.pciDevices(await ask('lspci', ['-vmmk']))),
    power: () => hardware.power(files),
    printers: async () => {
      await printing.refresh();
      return printersTable(printing.state(), (state) => phrase(PRINTER_STATES[state]));
    },
    thunderbolt: () => hardware.thunderbolt(files),
    usb: () => hardware.usb(files),
    network: () => net.interfaces(files),
    firewall: () => through('firewall-cmd', () => net.firewall(ask)),
    locations: () => through('nmcli', () => net.locations(ask)),
    volumes: () => net.volumes(files),
    wifi: () => through('nmcli', () => net.wifi(files, ask)),
    software: () => software.overview(files, version),
    accessibility,
    applications: async () => software.applications(await programs()),
    developer,
    extensions: () => software.extensions(files),
    fonts: () =>
      through('fc-list', async () =>
        software.fontFaces(await ask('fc-list', ['--format', software.FONTS])),
      ),
    frameworks: () =>
      through('ldconfig', async () => software.libraries(await ask('/sbin/ldconfig', ['-p']))),
    installations: () => through('rpm', () => software.installations(ask)),
    logs: async () => software.logs(await listReports()),
    panes: () =>
      SETTINGS_PAGES.length === 0
        ? NOTHING_FOUND
        : {
            items: SETTINGS_PAGES.map((id) => ({
              id,
              name: phrase(id),
              facts: fact('Supported By', 'YuzuOS'),
            })),
          },
    startup: () => software.startup(files, ask, config),
  };
  return { read: async (section) => read[section]() };
}
