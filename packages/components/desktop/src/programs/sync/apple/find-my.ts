/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  DeviceForm,
  LocatorDevice,
  LocatorPerson,
  LocatorProvider,
  LostModeConfig,
  ProviderSnapshot,
} from '../../locator/types.js';
import type { AppleAccount } from './account.js';
import { AppleError } from './line.js';
import { bytesToBase64 } from './srp.js';

const PATH = '/fmipservice/client/web';
const FMF_PATH = '/fmipservice/client/fmfWeb';
const DEVICE_IMG_BASE = 'https://statici.icloud.com/fmipmobile/deviceImages-9.0';
const KNOWN_CLASSES = new Set([
  'iPhone', 'iPad', 'Watch', 'MacBookPro', 'MacBookAir', 'MacBook',
  'iMac', 'Macmini', 'MacStudio', 'MacPro', 'AudioAccessory', 'Accessory', 'AirPods', 'iPod',
]);
const FORMS: readonly (readonly [RegExp, DeviceForm])[] = [
  [/iphone|ipod/i, 'phone'], [/ipad/i, 'tablet'], [/watch/i, 'watch'],
  [/macbook/i, 'laptop'], [/mac/i, 'desktop'], [/airpods|beats|headphone/i, 'headphones'],
];
const TONES: readonly LocatorPerson['avatarTone'][] = ['accent', 'info', 'success', 'warning', 'critical'];
const FORM_RANK: Readonly<Record<DeviceForm, number>> = {
  phone: 0, watch: 1, tablet: 2, laptop: 3, desktop: 4,
  headphones: 5, 'earbud-left': 6, 'earbud-right': 7, accessory: 8,
};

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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || '?';
}

const EMOJI_RE = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*/u;

function firstEmoji(...texts: readonly string[]): string | undefined {
  for (const text of texts) {
    const hit = text.match(EMOJI_RE)?.[0];
    if (hit) return hit;
  }
  return undefined;
}

function readApplePlace(location: unknown): string | undefined {
  const addr = at(location, 'address');
  if (typeof addr !== 'object' || addr === null) return undefined;
  const lines = at(addr, 'formattedAddressLines');
  if (Array.isArray(lines)) {
    const parts = lines.filter((l): l is string => typeof l === 'string' && l.trim().length > 0);
    if (parts.length > 0) return parts.slice(0, 2).join(', ');
  }
  const full = textAt(addr, 'mapItemFullAddress').trim();
  if (full) return full;
  const street = textAt(addr, 'streetAddress').trim();
  const city = textAt(addr, 'locality').trim();
  const region = textAt(addr, 'stateCode').trim() || textAt(addr, 'administrativeArea').trim();
  if (street && city) return `${street}, ${city}`;
  if (city && region) return `${city}, ${region}`;
  return city || street || undefined;
}

function detectImageMime(bytes: Uint8Array): string {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return 'image/png';
  if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[8] === 0x57 && bytes[9] === 0x45)
    return 'image/webp';
  if (bytes[0] === 0x3c) return 'image/svg+xml';
  return 'image/jpeg';
}

function toneFor(seed: string): LocatorPerson['avatarTone'] {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return TONES[hash % TONES.length] ?? 'accent';
}

/**
 * Builds the official iCloud CDN product-image URL for an Apple hardware model
 * (fetched dynamically at runtime; zero proprietary images stored in the repo).
 */
export function appleDeviceImageUrl(
  deviceClass: string,
  rawDeviceModel: string,
  deviceColor?: string,
): string | undefined {
  const cls = deviceClass.trim();
  const raw = rawDeviceModel.trim();
  if (!cls || !raw || !KNOWN_CLASSES.has(cls)) return undefined;
  const color = deviceColor?.trim().replace(/[^a-z0-9_-]/gi, '') ?? '';
  const modelSegment = color && !raw.includes('-') ? `${raw}-${color}` : raw;
  return `${DEVICE_IMG_BASE}/${encodeURIComponent(cls)}/${encodeURIComponent(modelSegment)}/online-infobox__2x.png`;
}

/** One of the devices, as the service tells of it. */
export function readAppleDevice(
  given: unknown,
  members: unknown,
  now: number,
): LocatorDevice | undefined {
  const id = textAt(given, 'id');
  if (!id) return undefined;
  const deviceClass = textAt(given, 'deviceClass');
  const rawModel =
    textAt(given, 'rawDeviceModel') ||
    textAt(given, 'deviceModel').replace(/_/g, ',').replace(/-.*$/, '');
  const deviceColor = textAt(given, 'deviceColor');
  const imageUrl = appleDeviceImageUrl(deviceClass, rawModel, deviceColor);
  const sort = `${deviceClass} ${textAt(given, 'modelDisplayName')}`;
  const place = at(given, 'location');
  const [lat, lon] = [numberAt(place, 'latitude'), numberAt(place, 'longitude')];
  const accuracyM = numberAt(place, 'horizontalAccuracy');
  const placeName = readApplePlace(place);
  const level = numberAt(given, 'batteryLevel');
  const power = textAt(given, 'batteryStatus');
  const shared = at(given, 'fmlyShare') === true;
  const prsId = textAt(given, 'prsId');
  const owner = at(members, prsId);
  const ownerName = `${textAt(owner, 'firstName')} ${textAt(owner, 'lastName')}`.trim();
  const lost = at(given, 'lostDevice');
  const phone = textAt(lost, 'ownerNbr');
  const message = textAt(lost, 'text');
  return {
    kind: 'device',
    id: `apple:${id}`,
    provider: 'apple-bridge',
    group: shared ? 'shared' : 'mine',
    ...(prsId ? { ownerId: prsId } : {}),
    ...(shared && ownerName ? { ownerName } : {}),
    name: textAt(given, 'name'),
    model: textAt(given, 'deviceDisplayName') || textAt(given, 'modelDisplayName'),
    form: FORMS.find(([known]) => known.test(sort))?.[1] ?? 'accessory',
    ...(imageUrl ? { imageUrl } : {}),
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
    ...(placeName ? { place: placeName } : {}),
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

/** Derives People entries from Family Sharing `membersInfo` + each person's primary located device. */
function deriveFamilyPeople(
  members: unknown,
  devices: readonly LocatorDevice[],
  selfPrsId: string,
  now: number,
): readonly LocatorPerson[] {
  if (typeof members !== 'object' || members === null) return [];
  const people: LocatorPerson[] = [];
  for (const [prsId, raw] of Object.entries(members)) {
    if (selfPrsId && prsId === selfPrsId) continue;
    const first = textAt(raw, 'firstName');
    const last = textAt(raw, 'lastName');
    const handle = textAt(raw, 'appleId');
    const name = `${first} ${last}`.trim() || handle;
    if (!name) continue;
    const owned = devices
      .filter((d) => d.ownerId === prsId || (d.group === 'shared' && d.ownerName === name))
      .toSorted((a, b) => {
        const locDiff = Number(Boolean(b.coord)) - Number(Boolean(a.coord));
        if (locDiff !== 0) return locDiff;
        const rankDiff = (FORM_RANK[a.form] ?? 9) - (FORM_RANK[b.form] ?? 9);
        if (rankDiff !== 0) return rankDiff;
        return b.updatedAt - a.updatedAt;
      });
    const primary = owned[0];
    people.push({
      kind: 'person',
      id: `apple-person:${prsId}`,
      provider: 'apple-bridge',
      name,
      initials: initialsOf(name),
      avatarTone: toneFor(prsId || name),
      handle,
      favorite: false,
      ...(primary?.coord ? { coord: primary.coord } : {}),
      ...(primary?.place ? { place: primary.place } : {}),
      updatedAt: primary?.updatedAt ?? now,
      sharingWithMe: true,
      sharingMyLocation: true,
      notifyArrive: false,
      notifyLeave: false,
    });
  }
  return people;
}

/** The devices and people of the Apple Account and its Family Sharing group, with Contacts avatars. */
export class AppleDevices implements LocatorProvider {
  readonly id = 'apple-bridge' as const;
  readonly name = 'Apple Account';
  private context: unknown;
  private fmfSupported = true;
  private contactsAddress = '';
  private contactPhotoUrls = new Map<string, string>();
  private contactEmojis = new Map<string, string>();
  private avatarDataCache = new Map<string, string>();

  constructor(
    private readonly account: Pick<AppleAccount, 'has' | 'ask' | 'load'> & {
      readonly state: { readonly state: () => { readonly step: string; readonly address: string } };
    },
    private readonly now: () => number = Date.now,
  ) {}

  private answer(
    devices: readonly LocatorDevice[],
    people: readonly LocatorPerson[] = [],
    failed?: string,
  ): ProviderSnapshot {
    const { step } = this.account.state.state();
    return {
      people,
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

  /** Loads iCloud Contacts photos & emoji avatars (merging duplicate cards by name/email). */
  private async ensureContactsIndex(): Promise<void> {
    const address = this.account.state.state().address;
    if (!address || address === this.contactsAddress || !this.account.has('contacts')) return;
    this.contactsAddress = address;
    this.contactPhotoUrls.clear();
    this.contactEmojis.clear();
    try {
      const data = await this.account.ask('contacts', '/co/startup?order=last,first&locale=en_US');
      const contacts = at(data, 'contacts');
      if (!Array.isArray(contacts)) return;
      const firstNameCount = new Map<string, number>();
      const parsed = contacts.map((c) => {
        const first = textAt(c, 'firstName').trim();
        const last = textAt(c, 'lastName').trim();
        const nick = textAt(c, 'nickName').trim();
        const fullName = `${first} ${last}`.trim().toLowerCase();
        const firstKey = first.toLowerCase();
        if (firstKey) firstNameCount.set(firstKey, (firstNameCount.get(firstKey) ?? 0) + 1);
        const photo = at(c, 'photo');
        const photoUrl = textAt(photo, 'url');
        const emoji = firstEmoji(
          textAt(c, 'emoji'),
          textAt(photo, 'emoji'),
          textAt(photo, 'text'),
          nick,
          textAt(c, 'prefix'),
          textAt(c, 'suffix'),
          first,
          last,
        );
        const emails: string[] = [];
        const rawEmails = at(c, 'emailAddresses');
        if (Array.isArray(rawEmails)) {
          for (const entry of rawEmails) {
            const addr = textAt(entry, 'field').trim().toLowerCase();
            if (addr) emails.push(addr);
          }
        }
        return { fullName, firstKey, nick: nick.toLowerCase(), photoUrl, emoji, emails };
      });
      const cards = parsed.map((c) => ({
        ...c,
        keys: [
          c.fullName,
          c.nick,
          ...(c.firstKey && firstNameCount.get(c.firstKey) === 1 ? [c.firstKey] : []),
          ...c.emails,
        ].filter(Boolean),
      }));
      // Pass 1: index photos & emojis; Pass 2: propagate across split duplicate cards.
      for (const c of cards) {
        for (const key of c.keys) {
          if (c.photoUrl && !this.contactPhotoUrls.has(key)) this.contactPhotoUrls.set(key, c.photoUrl);
          if (c.emoji && !this.contactEmojis.has(key)) this.contactEmojis.set(key, c.emoji);
        }
      }
      for (const c of cards) {
        const sharedPhoto = c.keys.map((k) => this.contactPhotoUrls.get(k)).find(Boolean);
        const sharedEmoji = c.keys.map((k) => this.contactEmojis.get(k)).find(Boolean);
        for (const key of c.keys) {
          if (sharedPhoto && !this.contactPhotoUrls.has(key)) this.contactPhotoUrls.set(key, sharedPhoto);
          if (sharedEmoji && !this.contactEmojis.has(key)) this.contactEmojis.set(key, sharedEmoji);
        }
      }
    } catch {
      // Contacts photo enrichment is best-effort.
    }
  }

  private async attachAvatars(people: readonly LocatorPerson[]): Promise<readonly LocatorPerson[]> {
    if (people.length === 0) return people;
    await this.ensureContactsIndex();
    return Promise.all(
      people.map(async (person) => {
        const handleKey = person.handle.trim().toLowerCase();
        const nameKey = person.name.trim().toLowerCase();
        const firstKey = nameKey.split(/\s+/)[0] ?? '';
        const lookupKeys = [handleKey, nameKey, firstKey].filter(Boolean);
        const photoUrl = lookupKeys.map((k) => this.contactPhotoUrls.get(k)).find(Boolean);
        const emoji =
          lookupKeys.map((k) => this.contactEmojis.get(k)).find(Boolean) ??
          firstEmoji(person.name);
        if (photoUrl) {
          let avatarUrl = this.avatarDataCache.get(photoUrl);
          if (!avatarUrl) {
            try {
              const bytes = await this.account.load(photoUrl);
              if (bytes.length > 0) {
                avatarUrl = `data:${detectImageMime(bytes)};base64,${bytesToBase64(bytes)}`;
                this.avatarDataCache.set(photoUrl, avatarUrl);
              }
            } catch {
              // Fall through to emoji/initials.
            }
          }
          if (avatarUrl) return { ...person, avatarUrl, ...(emoji ? { avatarEmoji: emoji } : {}) };
        }
        return emoji ? { ...person, avatarEmoji: emoji } : person;
      }),
    );
  }

  /** Optionally merges Find My Friends (`fmf`) people when the account still exposes web FMF. */
  private async fetchFmfPeople(now: number): Promise<readonly LocatorPerson[]> {
    if (!this.fmfSupported || !this.account.has('fmf')) return [];
    try {
      const told = await this.account.ask('fmf', `${FMF_PATH}/initClient`, {
        clientContext: { appVersion: '1.0' },
      });
      const following = at(told, 'following');
      const locations = at(told, 'locations');
      if (!Array.isArray(following) || following.length === 0) {
        this.fmfSupported = false;
        return [];
      }
      const locById = new Map<string, unknown>();
      if (Array.isArray(locations)) {
        for (const loc of locations) {
          const id = textAt(loc, 'id');
          if (id) locById.set(id, loc);
        }
      }
      return following.flatMap((entry): LocatorPerson[] => {
        const id = textAt(entry, 'id');
        if (!id) return [];
        const handles = at(entry, 'invitationAcceptedHandles');
        const handle =
          (Array.isArray(handles) && typeof handles[0] === 'string' ? handles[0] : '') ||
          textAt(entry, 'handle') ||
          id;
        const loc = at(locById.get(id), 'location');
        const [lat, lon] = [numberAt(loc, 'latitude'), numberAt(loc, 'longitude')];
        const accuracyM = numberAt(loc, 'horizontalAccuracy');
        const placeName = readApplePlace(loc);
        return [
          {
            kind: 'person',
            id: `apple-fmf:${id}`,
            provider: 'apple-bridge',
            name: handle,
            initials: initialsOf(handle),
            avatarTone: toneFor(id),
            handle,
            favorite: false,
            ...(lat !== undefined && lon !== undefined
              ? { coord: { lat, lon, ...(accuracyM !== undefined ? { accuracyM } : {}) } }
              : {}),
            ...(placeName ? { place: placeName } : {}),
            updatedAt: numberAt(loc, 'timeStamp') ?? now,
            sharingWithMe: true,
            sharingMyLocation: false,
            notifyArrive: false,
            notifyLeave: false,
          },
        ];
      });
    } catch {
      return [];
    }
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
      const now = this.now();
      const context = at(told, 'serverContext');
      this.context = context === undefined ? undefined : { ...object(context), theftLoss: null };
      const userInfo = at(told, 'userInfo');
      const members = at(userInfo, 'membersInfo');
      const selfPrsId = textAt(userInfo, 'prsId');
      const content = at(told, 'content');
      const devices = (Array.isArray(content) ? content : []).flatMap(
        (one: unknown) => readAppleDevice(one, members, now) ?? [],
      );
      const familyPeople = deriveFamilyPeople(members, devices, selfPrsId, now);
      const fmfPeople = await this.fetchFmfPeople(now);
      const seenHandles = new Set(familyPeople.map((p) => p.handle.toLowerCase()).filter(Boolean));
      const merged = [
        ...familyPeople,
        ...fmfPeople.filter((p) => !seenHandles.has(p.handle.toLowerCase())),
      ];
      const people = await this.attachAvatars(merged);
      return this.answer(devices, people);
    } catch (error) {
      this.context = undefined;
      return this.answer([], [], error instanceof AppleError ? error.problem : 'server');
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
