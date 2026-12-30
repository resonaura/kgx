/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  DeviceForm,
  LocatorDevice,
  LocatorProvider,
  LostModeConfig,
  ProviderSnapshot,
} from '../../locator/types.js';
import type { AppleAccount } from './account.js';
import { AppleError } from './line.js';

const PATH = '/fmipservice/client/web';
const FORMS: readonly (readonly [RegExp, DeviceForm])[] = [
  [/iphone|ipod/i, 'phone'],
  [/ipad/i, 'tablet'],
  [/watch/i, 'watch'],
  [/macbook/i, 'laptop'],
  [/mac/i, 'desktop'],
  [/airpods|beats|headphone/i, 'headphones'],
];

const object = (value: unknown): object =>
  typeof value === 'object' && value !== null ? value : {};
const at = (value: unknown, key: string): unknown => Reflect.get(object(value), key);
const textAt = (value: unknown, key: string): string => {
  const found = at(value, key);
  return typeof found === 'string' ? found : '';
};
const numberAt = (value: unknown, key: string): number | undefined => {
  const found = at(value, key);
  return typeof found === 'number' && Number.isFinite(found) ? found : undefined;
};

/** One of the devices, as the service tells of it. */
export function readAppleDevice(
  given: unknown,
  members: unknown,
  now: number,
): LocatorDevice | undefined {
  const id = textAt(given, 'id');
  if (!id) return undefined;
  const sort = `${textAt(given, 'deviceClass')} ${textAt(given, 'modelDisplayName')}`;
  const place = at(given, 'location');
  const [lat, lon] = [numberAt(place, 'latitude'), numberAt(place, 'longitude')];
  const accuracyM = numberAt(place, 'horizontalAccuracy');
  const level = numberAt(given, 'batteryLevel');
  const power = textAt(given, 'batteryStatus');
  const shared = at(given, 'fmlyShare') === true;
  const owner = at(members, textAt(given, 'prsId'));
  const ownerName = `${textAt(owner, 'firstName')} ${textAt(owner, 'lastName')}`.trim();
  const lost = at(given, 'lostDevice');
  const phone = textAt(lost, 'ownerNbr');
  const message = textAt(lost, 'text');
  return {
    kind: 'device',
    id: `apple:${id}`,
    provider: 'apple-bridge',
    group: shared ? 'shared' : 'mine',
    ...(shared && ownerName ? { ownerName } : {}),
    name: textAt(given, 'name'),
    model: textAt(given, 'deviceDisplayName') || textAt(given, 'modelDisplayName'),
    form: FORMS.find(([known]) => known.test(sort))?.[1] ?? 'accessory',
    online: textAt(given, 'deviceStatus') === '200',
    ...(level === undefined || power === 'Unknown' || power === ''
      ? {}
      : {
          battery: {
            level: Math.round(level * 100),
            charging: power === 'Charging',
            source: 'system' as const,
          },
        }),
    ...(lat === undefined || lon === undefined
      ? {}
      : { coord: { lat, lon, ...(accuracyM === undefined ? {} : { accuracyM }) } }),
    updatedAt: numberAt(place, 'timeStamp') ?? now,
    sound: 'idle',
    lost: {
      active: at(given, 'lostModeEnabled') === true,
      ...(phone ? { phone } : {}),
      ...(message ? { message } : {}),
    },
    notifyFound: false,
    notifyLeftBehind: false,
    // To erase a device is for its owner to do on the site of Apple, where it asks for the password.
    canErase: false,
    canLock: at(given, 'lostModeCapable') === true,
  };
}

/** The devices of the Apple Account and of its family. People and AirTags are not told on the web. */
export class AppleDevices implements LocatorProvider {
  readonly id = 'apple-bridge' as const;
  readonly name = 'Apple Account';
  private context: unknown;

  constructor(
    private readonly account: AppleAccount,
    private readonly now: () => number = Date.now,
  ) {}

  private answer(devices: readonly LocatorDevice[], failed?: string): ProviderSnapshot {
    const { step } = this.account.state.state();
    return {
      people: [],
      devices,
      items: [],
      health: {
        id: this.id,
        name: this.name,
        installed: true,
        connected: step === 'in' && failed === undefined,
        detail: failed ?? '',
        ...(failed === undefined ? {} : { failed: true }),
      },
    };
  }

  async snapshot(): Promise<ProviderSnapshot> {
    if (!this.account.has('findme')) return this.answer([]);
    try {
      const told = await this.account.ask(
        'findme',
        `${PATH}/${this.context === undefined ? 'initClient' : 'refreshClient'}`,
        {
          clientContext: {
            appName: 'iCloud Find (Web)',
            appVersion: '2.0',
            apiVersion: '3.0',
            deviceListVersion: 1,
            fmly: true,
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            inactiveTime: 0,
            ...(this.context === undefined ? {} : { shouldLocate: true, selectedDevice: 'all' }),
          },
          ...(this.context === undefined
            ? {}
            : { serverContext: this.context, isUpdatingAllLocations: true }),
        },
      );
      const context = at(told, 'serverContext');
      this.context = context === undefined ? undefined : { ...object(context), theftLoss: null };
      const members = at(at(told, 'userInfo'), 'membersInfo');
      const content = at(told, 'content');
      const devices = (Array.isArray(content) ? content : []).flatMap(
        (one: unknown) => readAppleDevice(one, members, this.now()) ?? [],
      );
      return this.answer(devices);
    } catch (error) {
      this.context = undefined;
      return this.answer([], error instanceof AppleError ? error.problem : 'server');
    }
  }

  async playSound(entityId: string): Promise<'playing' | 'pending'> {
    await this.account.ask('findme', `${PATH}/playSound`, {
      device: entityId.replace(/^apple:/, ''),
      subject: 'Locator',
      clientContext: { fmly: true },
    });
    return 'pending';
  }

  async setLostMode(entityId: string, lost: LostModeConfig): Promise<void> {
    await this.account.ask('findme', `${PATH}/lostDevice`, {
      device: entityId.replace(/^apple:/, ''),
      lostModeEnabled: lost.active,
      trackingEnabled: lost.active,
      userText: Boolean(lost.message),
      text: lost.message ?? '',
      ownerNbr: lost.phone ?? '',
      emailUpdates: lost.active,
      passcode: '',
    });
  }
}
