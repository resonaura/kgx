/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  bytes,
  fact,
  group,
  MODEL_NAMES,
  NOTHING_FOUND,
  own,
  phrase,
  single,
  type Fact,
  type InfoItem,
  type InfoTable,
} from '@kgx/desktop/programs';
import { pairs, perhaps, type Ask, type Files } from './read.js';

/** The kinds of chassis of SMBIOS (DSP0134, 7.4.1) that say how a computer looks. */
const CHASSIS: Readonly<Record<keyof typeof MODEL_NAMES, readonly number[]>> = {
  laptop: [8, 9, 10, 11, 14, 30, 31, 32],
  'all-in-one': [13],
  tower: [3, 4, 5, 6, 7, 15, 17, 23, 24, 25, 28, 29],
  mini: [16, 33, 34, 35, 36],
};
const modelOf = (chassis: number | undefined): string | undefined => {
  if (chassis === undefined) return undefined;
  for (const kind of ['laptop', 'all-in-one', 'tower', 'mini'] as const)
    if (CHASSIS[kind].includes(chassis)) return MODEL_NAMES[kind];
  return undefined;
};
/** What makers write who have nothing to say. */
const real = (text: string | undefined): string | undefined =>
  text &&
  !/to be filled|default string|not specified|system (product|serial)|^0+$|^none$/i.test(text)
    ? text
    : undefined;

export async function overview(files: Files): Promise<InfoTable> {
  const dmi = async (name: string) => real(await files.text('sys/class/dmi/id', name));
  const cpu = (await files.text('proc/cpuinfo')) ?? '';
  const first = pairs(cpu);
  const memory = pairs((await files.text('proc/meminfo')) ?? '');
  const cores = new Set<string>();
  let socket = '0';
  let threads = 0;
  for (const line of cpu.split('\n')) {
    const [name = '', value = ''] = line.split(':').map((one) => one.trim());
    if (name === 'processor') threads += 1;
    if (name === 'physical id') socket = value;
    if (name === 'core id') cores.add(`${socket}/${value}`);
  }
  const speed = await files.number('sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq');
  const chassis = await files.number('sys/class/dmi/id/chassis_type');
  const board = await files.text('proc/device-tree/model');
  return single(phrase('Hardware Overview'), [
    ...fact('Model Name', (await dmi('product_name')) ?? board ?? modelOf(chassis)),
    ...fact('Model Identifier', (await dmi('product_sku')) ?? (await dmi('product_family'))),
    ...fact('Manufacturer', await dmi('sys_vendor')),
    ...fact('Chip', first.get('model name') ?? first.get('Hardware')),
    ...fact('Processor Speed', speed ? `${(speed / 1_000_000).toFixed(2)} GHz` : undefined),
    ...fact('Total Number of Cores', cores.size || threads || undefined),
    ...fact('Number of Processors', threads || undefined),
    ...fact('Memory', bytes(Number.parseInt(memory.get('MemTotal') ?? '', 10) * 1024)),
    ...fact('System Firmware Version', await dmi('bios_version')),
    ...fact('Boot ROM Vendor', await dmi('bios_vendor')),
    ...fact('Boot ROM Release Date', await dmi('bios_date')),
    ...fact('Serial Number', await dmi('product_serial')),
  ]);
}

/** The bars of memory as `udevadm info` tells them of the firmware, for which nobody has to be root. */
export function memoryBars(text: string): readonly InfoItem[] {
  const fields = pairs(text.replace(/^E: /gm, ''), '=');
  const items: InfoItem[] = [];
  for (let at = 0; fields.has(`MEMORY_DEVICE_${at}_LOCATOR`) || at < 1; at += 1) {
    const of = (name: string) => real(fields.get(`MEMORY_DEVICE_${at}_${name}`));
    const slot = of('LOCATOR');
    if (slot === undefined) continue;
    const size = Number(of('SIZE'));
    const there = size > 0;
    const speed = of('CONFIGURED_SPEED_MTS') ?? of('SPEED_MTS');
    items.push({
      id: `${at}`,
      name: slot,
      cells: { size: there ? { bytes: size } : phrase('Empty'), type: of('TYPE') ?? '—' },
      facts: there
        ? [
            ...fact('Size', { bytes: size }),
            ...fact('Type', of('TYPE')),
            ...fact('Speed', speed ? `${speed} MT/s` : undefined),
            ...fact('Manufacturer', of('MANUFACTURER')),
            ...fact('Part Number', of('PART_NUMBER')),
            ...fact('Serial Number', of('SERIAL_NUMBER')),
          ]
        : fact('Status', phrase('Empty')),
    });
  }
  return items;
}

export async function memory(files: Files, ask: Ask): Promise<InfoTable> {
  const info = pairs((await files.text('proc/meminfo')) ?? '');
  const kib = (name: string) => bytes(Number.parseInt(info.get(name) ?? '', 10) * 1024);
  const bars = memoryBars(await perhaps(ask('udevadm', ['info', '/sys/devices/virtual/dmi/id'])));
  const all: InfoItem = {
    id: 'all',
    name: phrase('Memory'),
    cells: { size: kib('MemTotal') ?? '—' },
    facts: [
      ...fact('Size', kib('MemTotal')),
      ...fact('Free Space', kib('MemAvailable')),
      ...group('Swap', [...fact('Size', kib('SwapTotal')), ...fact('Free Space', kib('SwapFree'))]),
    ],
  };
  return {
    columns: [
      { id: 'size', label: 'Size', width: 100 },
      { id: 'type', label: 'Type', width: 100 },
    ],
    items: [all, ...bars],
  };
}

/** `lspci -vmmk`: a device after another, with an empty line between them. */
export function pciDevices(text: string): InfoTable {
  const items = text.split('\n\n').flatMap((block): readonly InfoItem[] => {
    const of = pairs(block);
    const slot = of.get('Slot');
    if (!slot) return [];
    const kind = of.get('Class') ?? '';
    return [
      {
        id: slot,
        name: of.get('Device') ?? slot,
        cells: { type: kind, slot },
        facts: [
          ...fact('Name', of.get('Device')),
          ...fact('Type', kind),
          ...fact('Vendor', of.get('Vendor')),
          ...fact('Slot', slot),
          ...fact('Revision', of.get('Rev')),
          ...fact('Subsystem Vendor ID', of.get('SVendor')),
          ...fact('Subsystem ID', of.get('SDevice')),
          ...fact('Driver', of.get('Driver')),
        ],
      },
    ];
  });
  return {
    columns: [
      { id: 'type', label: 'Type', width: 210 },
      { id: 'slot', label: 'Slot', width: 90 },
    ],
    items,
  };
}

const SPEEDS: Readonly<Record<string, string>> = {
  '1.5': '1.5 Mb/s',
  '12': '12 Mb/s',
  '480': '480 Mb/s',
  '5000': '5 Gb/s',
  '10000': '10 Gb/s',
  '20000': '20 Gb/s',
};
/** `1-2.3` hangs on `1-2`, and that on the bus `usb1`. */
export async function usb(files: Files): Promise<InfoTable> {
  const ROOT = 'sys/bus/usb/devices';
  const names = (await files.list(ROOT)).filter((name) => !name.includes(':'));
  const busOf = (name: string) => Number(name.replace('usb', '').split('-')[0]);
  const ordered = names.toSorted(
    (a, b) =>
      busOf(a) - busOf(b) ||
      Number(b.startsWith('usb')) - Number(a.startsWith('usb')) ||
      a.localeCompare(b, 'en', { numeric: true }),
  );
  const items = await Promise.all(
    ordered.map(async (id): Promise<InfoItem> => {
      const of = (name: string) => files.text(ROOT, id, name);
      const hex = async (name: string) => {
        const value = await of(name);
        return value && `0x${value}`;
      };
      const name = await of('product');
      const speed = await of('speed');
      return {
        id,
        name: name ?? phrase('Unnamed Device'),
        depth: id.startsWith('usb') ? 0 : id.split('.').length,
        facts: [
          ...fact('Manufacturer', await of('manufacturer')),
          ...fact('Product ID', await hex('idProduct')),
          ...fact('Vendor ID', await hex('idVendor')),
          ...fact('Version', await of('bcdDevice')),
          ...fact('Serial Number', id.startsWith('usb') ? undefined : await of('serial')),
          ...fact('Link Speed', speed && (SPEEDS[speed] ?? `${speed} Mb/s`)),
          ...fact('Removable', (await of('removable')) === 'removable' ? true : undefined),
        ],
      };
    }),
  );
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

export async function thunderbolt(files: Files): Promise<InfoTable> {
  const ROOT = 'sys/bus/thunderbolt/devices';
  const names = (await files.list(ROOT)).filter((name) => /^\d+-\d+$/.test(name));
  const items = await Promise.all(
    names.map(async (id): Promise<InfoItem> => {
      const of = (name: string) => files.text(ROOT, id, name);
      return {
        id,
        name: (await of('device_name')) ?? id,
        facts: [
          ...fact('Vendor', await of('vendor_name')),
          ...fact('Version', await of('nvm_version')),
          ...fact('Link Speed', await of('rx_speed')),
          ...fact(
            'Status',
            phrase((await of('authorized')) === '0' ? 'Not Connected' : 'Connected'),
          ),
        ],
      };
    }),
  );
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

export async function camera(files: Files): Promise<InfoTable> {
  const ROOT = 'sys/class/video4linux';
  const items: InfoItem[] = [];
  for (const id of await files.list(ROOT)) {
    // One camera has several ends; the first is the one with the picture.
    if ((await files.text(ROOT, id, 'index')) !== '0') continue;
    items.push({
      id,
      name: (await files.text(ROOT, id, 'name')) ?? id,
      facts: [
        ...fact('Device Name', `/dev/${id}`),
        ...fact('Driver', await files.link(ROOT, id, 'device/driver')),
      ],
    });
  }
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

export async function power(files: Files): Promise<InfoTable> {
  const ROOT = 'sys/class/power_supply';
  const items = await Promise.all(
    (await files.list(ROOT)).map(async (id): Promise<InfoItem> => {
      const of = (name: string) => files.text(ROOT, id, name);
      const number = (name: string) => files.number(ROOT, id, name);
      if ((await of('type')) !== 'Battery')
        return { id, name: id, facts: fact('Connected', (await number('online')) === 1) };
      const full = (await number('energy_full')) ?? (await number('charge_full'));
      const made = (await number('energy_full_design')) ?? (await number('charge_full_design'));
      const charge = await number('capacity');
      const volts = await number('voltage_now');
      const status = await of('status');
      return {
        id,
        name: phrase('Battery Information'),
        facts: [
          ...fact('State of Charge', charge === undefined ? undefined : `${charge} %`),
          ...fact('Charging', status === undefined ? undefined : status === 'Charging'),
          ...fact('Cycle Count', (await number('cycle_count')) || undefined),
          ...fact(
            'Maximum Capacity',
            full && made ? `${Math.min(100, Math.round((full / made) * 100))} %` : undefined,
          ),
          ...fact('Voltage', volts ? `${(volts / 1_000_000).toFixed(2)} V` : undefined),
          ...fact('Manufacturer', await of('manufacturer')),
          ...fact('Model Name', await of('model_name')),
          ...fact('Type', await of('technology')),
          ...fact('Serial Number', await of('serial_number')),
        ],
      };
    }),
  );
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

/** The cards that draw, and the screens that hang on each. */
export async function graphics(files: Files, ask: Ask): Promise<InfoTable> {
  const ROOT = 'sys/class/drm';
  const names = await files.list(ROOT);
  const devices = pciDevices(await perhaps(ask('lspci', ['-vmmk']))).items;
  const items: InfoItem[] = [];
  for (const card of names.filter((name) => /^card\d+$/.test(name))) {
    const slot = (await files.link(ROOT, card, 'device'))?.replace(/^0000:/, '');
    const known = devices.find(({ id }) => id === slot);
    items.push({
      id: card,
      name: known?.name ?? card,
      facts: [
        ...(known?.facts ?? fact('Driver', await files.link(ROOT, card, 'device/driver'))),
        ...fact('Memory', bytes(await files.number(ROOT, card, 'device/mem_info_vram_total'))),
      ],
    });
    for (const plug of names.filter((name) => name.startsWith(`${card}-`))) {
      if ((await files.text(ROOT, plug, 'status')) !== 'connected') continue;
      const [mode] = ((await files.text(ROOT, plug, 'modes')) ?? '').split('\n');
      const facts: readonly Fact[] = [
        ...fact('Resolution', mode?.replace('x', ' × ')),
        ...fact('Connection Type', plug.slice(card.length + 1)),
        ...fact('Enabled', (await files.text(ROOT, plug, 'enabled')) === 'enabled'),
      ];
      items.push({ id: plug, name: phrase('Display'), depth: 1, facts });
    }
  }
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

const listOf = (value: unknown): readonly Record<string, unknown>[] =>
  Array.isArray(value)
    ? value.flatMap((one: unknown) => (typeof one === 'object' && one !== null ? [{ ...one }] : []))
    : [];
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

/** `pactl -f json list sinks`, and the same for sources. */
export function soundDevices(told: string, way: 'Output' | 'Input'): readonly InfoItem[] {
  return listOf(JSON.parse(told || '[]')).flatMap((one): readonly InfoItem[] => {
    const name = text(one['name']) ?? '';
    // What is played can be heard again as a source: that is no device.
    if (name.endsWith('.monitor')) return [];
    const spec = text(one['sample_specification']) ?? '';
    const [, format, channels, rate] = /^(\S+) (\d+)ch (\d+)Hz$/.exec(spec) ?? [];
    const more: Record<string, unknown> = {
      ...(typeof one['properties'] === 'object' ? one['properties'] : {}),
    };
    return [
      {
        id: `${way} ${name}`,
        name: text(one['description']) ?? name,
        cells: { type: phrase(way) },
        facts: [
          ...fact('Type', phrase(way)),
          ...fact('Manufacturer', text(more['device.vendor.name'])),
          ...fact('Channels', channels),
          ...fact('Current SampleRate', rate && `${rate} Hz`),
          ...own('Format', format),
          ...fact('Connection Type', text(more['device.bus']) ?? text(more['device.api'])),
          ...fact('Driver', text(one['driver'])),
        ],
      },
    ];
  });
}
export async function audio(ask: Ask): Promise<InfoTable> {
  const [outputs, inputs] = await Promise.all([
    ask('pactl', ['-f', 'json', 'list', 'sinks']),
    ask('pactl', ['-f', 'json', 'list', 'sources']),
  ]);
  return {
    columns: [{ id: 'type', label: 'Type', width: 120 }],
    items: [...soundDevices(outputs, 'Output'), ...soundDevices(inputs, 'Input')],
  };
}

export async function bluetooth(ask: Ask): Promise<InfoTable> {
  const controller = await ask('bluetoothctl', ['show']);
  const [, address] = /^Controller (\S+)/m.exec(controller) ?? [];
  if (!address) return NOTHING_FOUND;
  const about = pairs(controller);
  const yes = (value: string | undefined) => (value === undefined ? undefined : value === 'yes');
  const items: InfoItem[] = [
    {
      id: address,
      name: phrase('Bluetooth Controller'),
      facts: [
        ...fact('Name', about.get('Name')),
        ...fact('Address', address),
        ...fact('Status', phrase(yes(about.get('Powered')) ? 'On' : 'Off')),
        ...fact('Discoverable', yes(about.get('Discoverable'))),
      ],
    },
  ];
  for (const line of (await ask('bluetoothctl', ['devices'])).split('\n')) {
    const [, id, name] = /^Device (\S+) (.*)$/.exec(line) ?? [];
    if (!id) continue;
    const of = pairs(await perhaps(ask('bluetoothctl', ['info', id])));
    const [, battery] = /\((\d+)\)/.exec(of.get('Battery Percentage') ?? '') ?? [];
    items.push({
      id,
      name: name ?? id,
      depth: 1,
      facts: [
        ...fact('Address', id),
        ...fact('Type', of.get('Icon')),
        ...fact('Paired', yes(of.get('Paired'))),
        ...fact('Connected', yes(of.get('Connected'))),
        ...fact('Battery Level', battery && `${battery} %`),
      ],
    });
  }
  return { items };
}
