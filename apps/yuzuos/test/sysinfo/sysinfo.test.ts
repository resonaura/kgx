/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { linesOf, wordsOf, type Fact, type InfoItem, type InfoTable } from '@kgx/desktop/programs';
import { WISHES } from '@kgx/desktop';
import * as hardware from '../../src/services/sysinfo/hardware.js';
import * as net from '../../src/services/sysinfo/network.js';
import { Files, through } from '../../src/services/sysinfo/read.js';
import * as software from '../../src/services/sysinfo/software.js';

const words = wordsOf({ ...WISHES.timeLocale, preferredLanguages: ['en-US'] });
/** The facts of an item as a person reads them. */
const told = (facts: readonly Fact[] = []): Readonly<Record<string, string | undefined>> =>
  Object.fromEntries(linesOf(facts, words).map(({ label, value }) => [label, value]));
const names = ({ items }: InfoTable) => items.map(({ name }) => words.value(name));
const first = ({ items }: InfoTable): InfoItem => {
  const [item] = items;
  if (!item) throw new Error('There is nothing in the table.');
  return item;
};
const missing = (): Promise<string> =>
  Promise.reject(Object.assign(new Error('spawn ENOENT'), { code: 'ENOENT' }));

let root = '';
let files: Files;
const DISK: Readonly<Record<string, string>> = {
  'proc/cpuinfo':
    'processor\t: 0\nmodel name\t: AMD Ryzen 7\nphysical id\t: 0\ncore id\t: 0\n\nprocessor\t: 1\nphysical id\t: 0\ncore id\t: 0\n\nprocessor\t: 2\nphysical id\t: 0\ncore id\t: 1\n\nprocessor\t: 3\nphysical id\t: 0\ncore id\t: 1\n',
  'proc/meminfo': 'MemTotal:       16000000 kB\nMemAvailable:    8000000 kB\nSwapTotal: 0 kB\n',
  'proc/modules': 'xe 100 2 - Live 0x0\nbtrfs 2000 1 xe,raid6, Live 0x0\n',
  'proc/self/mounts':
    '/dev/sda1 / btrfs rw 0 0\nnas:/films /mnt/My\\040Films nfs4 rw 0 0\nproc /proc proc rw 0 0\n',
  'sys/class/dmi/id/product_name': 'System Product Name\n',
  'sys/class/dmi/id/chassis_type': '10\n',
  'sys/class/dmi/id/sys_vendor': 'Yuzu\n',
  'sys/bus/usb/devices/usb1/product': 'xHCI Host Controller\n',
  'sys/bus/usb/devices/usb1/speed': '480\n',
  'sys/bus/usb/devices/1-2/product': 'Hub\n',
  'sys/bus/usb/devices/1-2.3/product': 'Keyboard\n',
  'sys/bus/usb/devices/1-2.3/idVendor': '05ac\n',
  'sys/bus/usb/devices/1-2.3/speed': '12\n',
  'sys/bus/usb/devices/1-2:1.0/bInterfaceClass': '09\n',
  'sys/class/video4linux/video0/index': '0\n',
  'sys/class/video4linux/video0/name': 'Webcam\n',
  'sys/class/video4linux/video1/index': '1\n',
  'sys/class/video4linux/video1/name': 'Webcam\n',
  'sys/class/power_supply/AC/type': 'Mains\n',
  'sys/class/power_supply/AC/online': '1\n',
  'sys/class/power_supply/BAT0/type': 'Battery\n',
  'sys/class/power_supply/BAT0/energy_full': '45000000\n',
  'sys/class/power_supply/BAT0/energy_full_design': '50000000\n',
  'sys/class/power_supply/BAT0/capacity': '80\n',
  'sys/class/power_supply/BAT0/status': 'Discharging\n',
  'sys/class/power_supply/BAT0/cycle_count': '120\n',
  'sys/class/power_supply/BAT0/voltage_now': '11800000\n',
  'home/autostart/player.desktop': '[Desktop Entry]\nName=Player\nExec=player --quiet\n',
  'etc/xdg/autostart/player.desktop': '[Desktop Entry]\nName=Old Player\n',
  'etc/xdg/autostart/agent.desktop': '[Desktop Entry]\nName=Agent\nHidden=true\n',
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'yuzu-sysinfo-'));
  files = new Files(root);
  for (const [path, text] of Object.entries(DISK)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  await symlink('../../drivers/uvcvideo', join(root, 'sys/class/video4linux/video0/link'));
});
afterAll(() => rm(root, { recursive: true, force: true }));

describe('the hardware of a Linux', () => {
  it('is told without what a maker did not fill in', async () => {
    const facts = told(first(await hardware.overview(files)).facts);
    expect(facts).toMatchObject({
      'Model Name': 'Yuzu Air',
      Manufacturer: 'Yuzu',
      Chip: 'AMD Ryzen 7',
      'Total Number of Cores': '2',
      'Number of Processors': '4',
    });
    expect(facts).not.toHaveProperty('Serial Number');
  });
  it('has its bars of memory, the empty ones too', () => {
    const bars = hardware.memoryBars(
      'P: /devices/virtual/dmi/id\nE: MEMORY_DEVICE_0_LOCATOR=DIMM 0\nE: MEMORY_DEVICE_0_SIZE=8589934592\nE: MEMORY_DEVICE_0_TYPE=DDR5\nE: MEMORY_DEVICE_0_CONFIGURED_SPEED_MTS=5600\nE: MEMORY_DEVICE_1_LOCATOR=DIMM 1\nE: MEMORY_DEVICE_1_PRESENT=0\n',
    );
    expect(bars.map(({ name }) => name)).toEqual(['DIMM 0', 'DIMM 1']);
    expect(told(bars[0]?.facts)).toMatchObject({ Type: 'DDR5', Speed: '5600 MT/s' });
    expect(told(bars[1]?.facts)).toEqual({ Status: 'Empty' });
    expect(hardware.memoryBars('')).toEqual([]);
  });
  it('has the devices of PCI', () => {
    const table = hardware.pciDevices(
      'Slot:\t00:02.0\nClass:\tVGA compatible controller\nVendor:\tIntel\nDevice:\tIris Xe\nRev:\t01\nDriver:\ti915\n\nSlot:\t01:00.0\nClass:\tNVMe\nVendor:\tSamsung\nDevice:\t980\n',
    );
    expect(names(table)).toEqual(['Iris Xe', '980']);
    expect(told(first(table).facts)).toMatchObject({ Driver: 'i915', Revision: '01' });
  });
  it('shows what hangs on what of USB', async () => {
    const table = await hardware.usb(files);
    expect(table.items.map(({ name, depth }) => [name, depth])).toEqual([
      ['xHCI Host Controller', 0],
      ['Hub', 1],
      ['Keyboard', 2],
    ]);
    expect(told(table.items[2]?.facts)).toMatchObject({
      'Vendor ID': '0x05ac',
      'Link Speed': '12 Mb/s',
    });
  });
  it('has a camera once, and a battery with what is left of it', async () => {
    expect(names(await hardware.camera(files))).toEqual(['Webcam']);
    const { items } = await hardware.power(files);
    expect(told(items[1]?.facts)).toMatchObject({
      'State of Charge': '80 %',
      Charging: 'No',
      'Cycle Count': '120',
      'Maximum Capacity': '90 %',
      Voltage: '11.80 V',
    });
  });
  it('has sound devices, and not what is played as one of them', () => {
    const source = (name: string) => ({
      name,
      description: name,
      driver: 'PipeWire',
      sample_specification: 's32le 2ch 48000Hz',
      properties: { 'device.bus': 'usb' },
    });
    const list = JSON.stringify([source('mic'), source('speaker.monitor')]);
    const [mic, ...others] = hardware.soundDevices(list, 'Input');
    expect(others).toEqual([]);
    expect(told(mic?.facts)).toMatchObject({ Channels: '2', 'Connection Type': 'usb' });
  });
});

describe('the network of a Linux', () => {
  it('reads fields that have colons themselves', () => {
    expect(net.nmcliFields('*:Home\\: up:AA\\:BB:x')).toEqual(['*', 'Home: up', 'AA:BB', 'x']);
  });
  it('has the network in use first, with its mode', () => {
    const table = net.wifiNetworks(
      ' :Cafe:11\\:22:Infra:1:2412 MHz:130 Mbit/s:90:\n*:Home:AA\\:BB:Infra:36:5180 MHz:540 Mbit/s:70:WPA3\n',
      'Connected to aa:bb\n\tsignal: -52 dBm\n\ttx bitrate: 1200.9 MBit/s 80MHz HE-MCS 11 HE-NSS 2\n',
    );
    expect(names(table)).toEqual(['Home', 'Cafe']);
    expect(told(first(table).facts)).toMatchObject({
      'PHY Mode': '802.11ax',
      Channel: '36 (5180 MHz)',
      Signal: '70 % (-52 dBm)',
    });
    expect(told(table.items[1]?.facts)).toMatchObject({ Security: 'None' });
  });
  it('has folders of other computers, and no others', async () => {
    const table = await net.volumes(files);
    expect(names(table)).toEqual(['My Films']);
    expect(told(first(table).facts)).toMatchObject({ 'Mounted From': 'nas:/films' });
  });
  it('has the zone of the firewall', async () => {
    const table = await net.firewall(() =>
      Promise.resolve('home (active)\n  target: default\n  services: ssh mdns\n  ports: 80/tcp\n'),
    );
    expect(told(first(table).facts)).toMatchObject({ Zone: 'home', Services: 'ssh mdns' });
  });
});

describe('the software of a Linux', () => {
  it('has the modules with who needs them', async () => {
    const table = await software.extensions(files);
    expect(names(table)).toEqual(['btrfs', 'xe']);
    expect(told(first(table).facts)).toMatchObject({ Dependencies: 'xe, raid6', Loaded: 'Yes' });
  });
  it('has the packages, the newest first, of either kind', async () => {
    const rpm = 'old\t1-1\t100\tFedora\tOld\nnew\t2-1\t200\tFedora\tNew\n';
    expect(names(await software.installations(() => Promise.resolve(rpm)))).toEqual(['new', 'old']);
    const deb = await software.installations((command) =>
      command === 'rpm' ? missing() : Promise.resolve('apt\t2.9\t\tDebian\tPackages\n'),
    );
    expect(told(first(deb).facts)['Install Date']).toBeUndefined();
  });
  it('has fonts and libraries', () => {
    const fonts = software.fontFaces('Inter\tBold\tTrueType\t262144\t/f/Inter.ttf\n');
    expect(told(first(fonts).facts)).toMatchObject({ Version: '4.000' });
    const libs = software.libraries(
      '2 libs found in cache\n\tlibz.so.1 (libc6,x86-64) => /lib64/libz.so.1\n\tliba.so (libc6) => /lib/liba.so\n',
    );
    expect(names(libs)).toEqual(['liba.so', 'libz.so.1']);
  });
  it('has what starts by itself, of the person before of the system', async () => {
    const table = await software.startup(files, missing, '/home');
    expect(table.items.map(({ name, cells }) => [name, words.value(cells?.['on'])])).toEqual([
      ['Player', 'Yes'],
      ['Agent', 'No'],
    ]);
  });
  it('tells which program is missing, and does not hide another failure', async () => {
    const table = await through('nmcli', () => net.locations(missing));
    expect(words.value(table.note)).toContain('nmcli');
    await expect(
      through('nmcli', () => net.locations(() => Promise.reject(new Error('refused')))),
    ).rejects.toThrow('refused');
  });
});
