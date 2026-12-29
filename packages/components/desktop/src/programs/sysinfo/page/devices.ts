/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { phrase } from '../../../locale/phrase.js';
import type { Message } from '../../../locale/i18n.js';
import {
  bytes,
  fact,
  group,
  own,
  NOT_TOLD,
  NOTHING_FOUND,
  single,
  type InfoItem,
  type InfoTable,
} from '../model.js';
import { call, flagAt, listAt, numberAt, part, textAt } from './ask.js';

/** Without the leave of the person a browser tells how many there are, but not what they are called. */
async function media(kind: MediaDeviceKind, plain: Message): Promise<readonly InfoItem[]> {
  const found = await call(part(navigator, 'mediaDevices'), 'enumerateDevices');
  const list = (Array.isArray(found) ? found : []).filter((one) => textAt(one, 'kind') === kind);
  return list.map((one, at): InfoItem => {
    const label = textAt(one, 'label');
    return {
      id: `${kind} ${at}`,
      name: label ?? phrase(plain),
      facts: [
        ...fact('Name', label ?? phrase('Told only after you allow it')),
        ...fact('Default', textAt(one, 'deviceId') === 'default' ? true : undefined),
      ],
    };
  });
}

/** The way that sound leaves this page. It is made for the question only and stays silent. */
async function output(): Promise<InfoItem | undefined> {
  if (typeof AudioContext === 'undefined') return undefined;
  const context = new AudioContext();
  const { sampleRate, baseLatency, destination } = context;
  const channels = destination.maxChannelCount;
  await context.close();
  return {
    id: 'output',
    name: phrase('Default Output Device'),
    facts: [
      ...fact('Output Channels', channels),
      ...fact('Current SampleRate', `${sampleRate} Hz`),
      ...fact('Latency', baseLatency ? `${(baseLatency * 1000).toFixed(1)} ms` : undefined),
    ],
  };
}

export async function audio(): Promise<InfoTable> {
  const main = await output();
  return {
    items: [
      ...(main ? [main] : []),
      ...(await media('audiooutput', 'Output')),
      ...(await media('audioinput', 'Microphone')),
    ],
  };
}

export async function camera(): Promise<InfoTable> {
  const items = await media('videoinput', 'Camera');
  return items.length > 0 ? { items } : NOTHING_FOUND;
}

export async function bluetooth(): Promise<InfoTable> {
  const port = part(navigator, 'bluetooth');
  if (!port) return NOT_TOLD;
  const there = await call(port, 'getAvailability');
  return single(phrase('Bluetooth Controller'), [
    ...fact('Supported', typeof there === 'boolean' ? there : undefined),
  ]);
}

const hex = (value: number | undefined): string | undefined =>
  value === undefined ? undefined : `0x${value.toString(16).padStart(4, '0')}`;

/** Those that the person has let this page use. Others are not told. */
export async function usb(): Promise<InfoTable> {
  const port = part(navigator, 'usb');
  if (!port) return NOT_TOLD;
  const found = await call(port, 'getDevices');
  const items = (Array.isArray(found) ? found : []).map((one, at): InfoItem => {
    const name = textAt(one, 'productName') ?? phrase('Unnamed Device');
    return {
      id: String(at),
      name,
      facts: [
        ...fact('Manufacturer', textAt(one, 'manufacturerName')),
        ...fact('Vendor ID', hex(numberAt(one, 'vendorId'))),
        ...fact('Product ID', hex(numberAt(one, 'productId'))),
        ...fact('Serial Number', textAt(one, 'serialNumber')),
      ],
    };
  });
  return items.length > 0
    ? { items }
    : { items, note: phrase('A browser tells only of devices that you have let this page use.') };
}

export function memory(): InfoTable {
  const heap = part(performance, 'memory');
  const all = numberAt(navigator, 'deviceMemory');
  return single(phrase('Memory'), [
    // Browsers round it, so that nobody is known by it.
    ...fact('Size', all === undefined ? undefined : `≈ ${all} GB`),
    ...group(phrase('This Page'), [
      ...fact('Used', bytes(numberAt(heap, 'usedJSHeapSize'))),
      ...fact('Reserved', bytes(numberAt(heap, 'totalJSHeapSize'))),
      ...fact('Limit', bytes(numberAt(heap, 'jsHeapSizeLimit'))),
    ]),
  ]);
}

export function network(): InfoTable {
  const link = part(navigator, 'connection');
  const down = numberAt(link, 'downlink');
  const trip = numberAt(link, 'rtt');
  return single(phrase('Network'), [
    ...fact('Connected', flagAt(navigator, 'onLine')),
    ...fact('Type', textAt(link, 'type')),
    ...fact('Speed', down === undefined ? undefined : `≈ ${down} Mb/s`),
    ...fact('Latency', trip === undefined ? undefined : `≈ ${trip} ms`),
    ...fact('Low Data Mode', flagAt(link, 'saveData')),
    ...fact('Server', location.host),
    ...fact(
      'Protocol',
      textAt(listAt(performance.getEntriesByType('navigation')), '0', 'nextHopProtocol'),
    ),
  ]);
}

/** How the page began, and what of the system can run in it. */
export function diagnostics(): InfoTable {
  const [start] = performance.getEntriesByType('navigation');
  const ms = (name: string): string | undefined => {
    const value = numberAt(start, name);
    return value ? `${Math.round(value)} ms` : undefined;
  };
  return {
    items: [
      {
        id: 'start',
        name: phrase('Start of the Page'),
        facts: [
          ...fact('Last Run', { date: performance.timeOrigin }),
          ...fact('Answer of the Server', ms('responseEnd')),
          ...fact('Page Ready', ms('domContentLoadedEventEnd')),
          ...fact('All Loaded', ms('loadEventEnd')),
        ],
      },
      {
        id: 'can',
        name: phrase('Capabilities'),
        facts: [
          ...own('WebAssembly', typeof WebAssembly === 'object'),
          ...fact('Shared Memory', typeof SharedArrayBuffer === 'function'),
          ...fact('Secure Context', isSecureContext),
          ...fact('Service Worker', 'serviceWorker' in navigator),
          ...own('WebGPU', 'gpu' in navigator),
        ],
      },
    ],
  };
}
