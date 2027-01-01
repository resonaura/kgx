/* SPDX-License-Identifier: Apache-2.0 */

export type CastDeviceCategory =
  | 'apple_tv'
  | 'set_top_box'
  | 'tv'
  | 'speaker'
  | 'speaker_group'
  | 'soundbar'
  | 'smart_display'
  | 'computer'
  | 'generic';
export type Protocol = 'airplay' | 'cast';
export type Purpose = 'screen' | 'audio' | 'media';
export type CastStatus =
  | 'available'
  | 'connecting'
  | 'pairing_required'
  | 'mirroring'
  | 'extending'
  | 'playing_audio'
  | 'error';
export interface ServiceRecord {
  type: '_airplay._tcp' | '_raop._tcp' | '_googlecast._tcp';
  name: string;
  host: string;
  ipAddress: string;
  port: number;
  txt: Record<string, string>;
  mac?: string;
  subnet?: string;
}
interface Address {
  id: string;
  name: string;
  model: string;
  host: string;
  ipAddress: string;
  port: number;
  mac: string;
  subnet?: string;
  audio: boolean;
  video: boolean;
  screen: boolean;
  group: boolean;
}
export interface AirPlayEndpoint extends Address {
  protocol: 'airplay';
  features: string;
  flags: number;
  pin: boolean;
  password: boolean;
  buffered: boolean;
  airplay2: boolean;
  pi: string;
  srcvers: string;
  raop?: { port: number; am: string; cn: string; md: string; vs: string; pk: string };
}
export interface CastEndpoint extends Address {
  protocol: 'cast';
  ca: number;
  ic: string;
  rs: string;
}
export interface UnifiedCastDevice {
  id: string;
  name: string;
  category: CastDeviceCategory;
  ipAddress: string;
  endpoints: { airplay?: AirPlayEndpoint; cast?: CastEndpoint };
  capabilities: {
    screenMirror: boolean;
    extendDisplay: boolean;
    audioOutput: boolean;
    mediaUrlCast: boolean;
    multiRoomAudio: boolean;
  };
  preferredProtocolFor: Record<Purpose, Protocol | null>;
  status: CastStatus;
  volume?: number;
  isMuted?: boolean;
}

function clean(name: string) {
  return name.replace(/\s+\(?(airplay|cast|chromecast)\)?$/i, '').trim() || name.trim();
}
function normalize(name: string) {
  return clean(name)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+tv$/, '')
    .replace(/[^\p{L}\p{N}]/gu, '');
}
export function hardware(raw = '') {
  const mac = raw.replace(/[:-]/g, '').toLowerCase();
  return /^[a-f0-9]{12}$/.test(mac) && !/^(0+|f+)$/.test(mac) ? mac : '';
}
export function addressOf(raw: string) {
  try {
    const addr = raw.includes(':') ? '[' + raw + ']' : raw;
    const host = new URL('http://' + addr).hostname.replace(/^\[|\]$/g, '');
    if (!host.includes(':') && (!/^\d+\.\d+\.\d+\.\d+$/.test(host) || host !== raw)) return '';
    return host;
  } catch {
    return '';
  }
}
function subnet(a: Address) {
  const ip = addressOf(a.ipAddress);
  if (!ip || /^(?:127\.|0\.|::1$|::$|::ffff:7f)/.test(ip)) return '';
  if (a.subnet) return a.subnet;
  if (!ip.includes(':')) return ip.split('.').slice(0, 3).join('.');
  const [l, r] = ip.split('::');
  const tail = r ? r.split(':') : [];
  const lead = l ? l.split(':') : [];
  return [...lead, ...Array(8 - tail.length - lead.length).fill('0'), ...tail]
    .slice(0, 4)
    .join(':');
}
export function classifyCastDevice({
  model = '',
  name = '',
  group,
  video,
  audio,
  ca = 0,
}: Partial<Address> & { ca?: number }): CastDeviceCategory {
  const text = model + ' ' + name;
  if (group || ca & 32 || /google cast group/i.test(model)) return 'speaker_group';
  if (/^AppleTV/i.test(model)) return 'apple_tv';
  if (/nest hub|smart display|echo show/i.test(text)) return 'smart_display';
  if (/soundbar|(?:^|\s)(?:beam|arc|ray|bar)\b|avr|denon|marantz|yamaha|receiver/i.test(text))
    return 'soundbar';
  if (/^(?:mac|imac|ipad|uxplay|airshow|yuzuos)/i.test(model)) return 'computer';
  if (/^(?:chromecast|google tv|(?:nvidia )?shield|mi box|roku|fire tv)/i.test(model))
    return 'set_top_box';
  if (
    /^(?:lg|webos|samsung|tizen|bravia|sony|vizio|hisense|tcl|philips)/i.test(model) ||
    ((video || ca & 1) && /(?:tv|odyssey|oled|qled|monitor|display)/i.test(text))
  )
    return 'tv';
  if (
    /audioaccessory|nest (audio|mini)|google home|sonos|homepod|bose|marshall|jbl/i.test(text) ||
    (!(video || ca & 1) && (audio || ca & 4))
  )
    return 'speaker';
  return 'generic';
}
const mask = (raw: string | undefined) =>
  raw && /^(?:0x[\da-f]+|\d+)$/i.test(raw) ? Number(raw) >>> 0 : 0;
export function parseService(r: ServiceRecord): AirPlayEndpoint | CastEndpoint {
  const { txt: t, host, port, ipAddress, subnet } = r;
  const base = { host: host.toLowerCase().replace(/\.$/, ''), port, ipAddress, subnet };
  if (r.type === '_googlecast._tcp') {
    const ca = mask(t.ca),
      model = t.md ?? '';
    const group = !!(ca & 32) || /^google cast group$/i.test(model);
    return {
      ...base,
      protocol: 'cast',
      id: t.id || host + ':' + port,
      name: t.fn || r.name,
      model,
      mac: hardware(r.mac),
      ca,
      ic: t.ic ?? '',
      rs: t.rs ?? '',
      group,
      video: !group && !!(ca & 1),
      screen: !group && !!(ca & 1),
      audio: !!(ca & 4) || group,
    };
  }
  const raop = r.type === '_raop._tcp';
  const mac = hardware(t.deviceid) || hardware(raop ? r.name.split('@')[0] : '');
  const features = t.features || t.ft || '';
  const [low, high] = features.split(',').map(mask);
  const flags = mask(t.flags || t.sf),
    buffered = !!(high & 256);
  return {
    ...base,
    protocol: 'airplay',
    id: mac || t.pk || host + ':' + port,
    name: raop ? r.name.replace(/^[^@]+@/, '') : r.name,
    model: t.model || t.am || '',
    mac,
    group: false,
    features,
    flags,
    buffered,
    airplay2: buffered || !!(high & 64),
    pi: t.pi ?? '',
    srcvers: t.srcvers ?? '',
    audio: raop || !!(low & 512) || buffered,
    video: !raop && !!(low & 1),
    screen: !raop && !!(low & 128),
    pin: !!(flags & 520),
    password: !!(flags & 128),
    raop: raop
      ? { port, am: t.am ?? '', cn: t.cn ?? '', md: t.md ?? '', vs: t.vs ?? '', pk: t.pk ?? '' }
      : undefined,
  };
}

/** Rank all candidates globally so a weak name match cannot consume another receiver's address. */
function rank(a: AirPlayEndpoint, b: Address, shared: boolean) {
  if (a.group || b.group) return 0;
  const sameName = !!normalize(a.name) && normalize(a.name) === normalize(b.name);
  const proxy =
    shared ||
    /homebridge|shairport|starlinghomehub|proxy/i.test(
      [a.host, b.host, a.model, b.model].join(' '),
    );
  const sameHost = a.host.endsWith('.local') && a.host === b.host;
  const sameIP = !!subnet(a) && addressOf(a.ipAddress) === addressOf(b.ipAddress);
  if (proxy && !sameName && (a.port !== b.port || !sameHost)) return 0;
  const mac = !!a.mac && (a.mac === b.mac || a.mac === hardware(b.id.replace(/-/g, '').slice(-12)));
  return (
    (sameIP ? 8 : 0) +
    (mac ? 4 : 0) +
    (sameHost ? 2 : 0) +
    (sameName && !!subnet(a) && subnet(a) === subnet(b) ? 1 : 0)
  );
}
const order = (a: Address, b: Address) =>
  a.id < b.id
    ? -1
    : a.id > b.id
      ? 1
      : Number(b.ipAddress.includes(':')) - Number(a.ipAddress.includes(':')) ||
        a.ipAddress.localeCompare(b.ipAddress);
function matches<B extends Address>(left: AirPlayEndpoint[], right: B[]) {
  const pairs = new Map<AirPlayEndpoint, B>(),
    used = new Set<B>();
  const shared = new Set<string>();
  for (const list of [left, right]) {
    const seen = new Set<string>();
    for (const e of list)
      if (!e.group) {
        if (seen.has(e.ipAddress)) shared.add(e.ipAddress);
        seen.add(e.ipAddress);
      }
  }
  const candidates = left.flatMap((a) =>
    right.map((b) => ({
      a,
      b,
      score: rank(a, b, shared.has(a.ipAddress) || shared.has(b.ipAddress)),
    })),
  );
  for (const { a, b, score } of candidates.sort(
    (x, y) => y.score - x.score || order(x.a, y.a) || order(x.b, y.b),
  )) {
    if (score && !pairs.has(a) && !used.has(b)) {
      pairs.set(a, b);
      used.add(b);
    }
  }
  return { pairs, rest: right.filter((b) => !used.has(b)) };
}
function merge(a?: AirPlayEndpoint, c?: CastEndpoint): UnifiedCastDevice {
  const primary = a ?? c;
  if (!primary) throw new Error('missing endpoint');
  const categories: CastDeviceCategory[] = [
    'speaker_group',
    'soundbar',
    'smart_display',
    'apple_tv',
    'computer',
    'tv',
    'set_top_box',
    'speaker',
    'generic',
  ];
  const category =
    categories.find(
      (k) => k === classifyCastDevice(primary) || (c && k === classifyCastDevice(c)),
    ) ?? 'generic';
  const prefer = (key: 'screen' | 'audio' | 'video'): Protocol | null =>
    a?.[key] ? 'airplay' : c?.[key] ? 'cast' : null;
  const screen = prefer('screen'),
    audio = prefer('audio'),
    media = prefer('video');
  return {
    id: primary.protocol + ':' + primary.id,
    name: clean(primary.name),
    ipAddress: primary.ipAddress,
    category,
    endpoints: { airplay: a, cast: c },
    preferredProtocolFor: { screen, audio, media },
    capabilities: {
      screenMirror: !!screen,
      extendDisplay: !!screen,
      audioOutput: !!audio,
      mediaUrlCast: !!media,
      multiRoomAudio: !!a?.buffered || !!primary.group,
    },
    status: 'available',
  };
}
export function deduplicateDevices(
  airplayList: readonly AirPlayEndpoint[],
  castList: readonly CastEndpoint[],
) {
  const unique = <T extends Address>(list: readonly T[]) => [
    ...new Map(list.toSorted(order).map((e) => [e.id, e])).values(),
  ];
  const air = unique(airplayList.filter((e) => !e.raop)),
    raop = unique(airplayList.filter((e) => e.raop));
  const first = matches(air, raop);
  const combined = air
    .map((a) => {
      const r = first.pairs.get(a);
      return r
        ? { ...a, audio: true, raop: r.raop, mac: a.mac || r.mac, model: a.model || r.model }
        : a;
    })
    .concat(first.rest);
  const physical = combined.map((a) =>
    a.pi && combined.some((b) => a !== b && b.pi === a.pi) ? { ...a, group: true } : a,
  );
  const { pairs, rest } = matches(physical, unique(castList));
  return [
    ...physical.map((a) => merge(a, pairs.get(a))),
    ...rest.map((c) => merge(undefined, c)),
  ].sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en'));
}

export class CastDeviceRegistry {
  private aliases = new Map<string, string>();
  ingest(records: readonly ServiceRecord[]) {
    const air: AirPlayEndpoint[] = [],
      cast: CastEndpoint[] = [];
    for (const record of records) {
      const e = parseService(record);
      if (e.protocol === 'airplay') air.push(e);
      else cast.push(e);
    }
    const taken = new Set<string>();
    return deduplicateDevices(air, cast).map((device) => {
      const keys = Object.values(device.endpoints).flatMap((e) =>
        e ? [e.protocol + ':' + e.id] : [],
      );
      const id =
        keys.map((k) => this.aliases.get(k)).find((k) => k && !taken.has(k)) ??
        keys.find((k) => !taken.has(k)) ??
        device.id;
      taken.add(id);
      for (const key of keys) this.aliases.set(key, id);
      return { ...device, id };
    });
  }
}
