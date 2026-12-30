/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { WebFace } from './face/scan.js';
import { createValue } from '../core/value.js';
import type {
  Account,
  BiometricAdapter,
  LockAuthAdapter,
  LockPlatform,
  PowerCommand,
  UserProfileAdapter,
  Verdict,
} from './ports.js';
import { decode, encode, PlatformCredentials, type Passkey } from './webauthn.js';

export const FIRST_UNLOCK = 'os.lockscreen.first_unlock_done';
const RECORD = 'os.lockscreen.profile.v1';
export const DEMO_PASSWORD = 'yuzu';
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>;
interface RecordData {
  user: Account;
  password?: { salt: string; hash: string };
  keys: readonly Passkey[];
  /** The first person is one always. */
  admin?: boolean;
}
interface Directory extends RecordData {
  members?: readonly RecordData[];
  active?: string;
  automatic?: boolean;
}
const initial: RecordData = { user: { id: 'yuzu', name: 'Yuzu', demo: true }, keys: [] };
export function pageStorage(): StoragePort | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const bytes = new TextEncoder().encode(password);
  try {
    const key = await crypto.subtle.importKey('raw', bytes, 'PBKDF2', false, ['deriveBits']);
    return await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
      key,
      256,
    );
  } finally {
    bytes.fill(0);
  }
}

/** The public demo credential is only valid before a visitor chooses a password. */
export class WebPlatformLockAdapter implements LockPlatform, LockAuthAdapter {
  readonly env = 'web';
  readonly firstVisit: boolean;
  readonly auth = this;
  readonly profile: UserProfileAdapter;
  readonly power;
  private readonly ownerFace?: WebFace;
  get face() {
    return this.record.user.id === 'yuzu' ? this.ownerFace : undefined;
  }
  readonly accounts = createValue<readonly Account[]>([]);
  readonly automatic = createValue(true);
  readonly credentials = createValue<readonly Passkey[]>([]);
  private directory: Directory = initial;
  private get record(): RecordData {
    return (
      this.directory.members?.find((m) => m.user.id === this.directory.active) ?? this.directory
    );
  }
  private broken = false;
  readonly surface = {
    lock: () => Promise.resolve(),
    unlock: async () => {
      try {
        this.storage?.setItem(FIRST_UNLOCK, 'true');
      } catch {
        this.onWarning('First unlock cannot be saved in this browser.');
      }
    },
  };
  constructor(
    private readonly storage: StoragePort | undefined = pageStorage(),
    perform: (command: PowerCommand) => void = () => location.reload(),
    private readonly onWarning: (message: string) => void = console.warn,
    private readonly demoSensor = false,
    createWorker?: () => Worker,
  ) {
    if (createWorker) this.ownerFace = new WebFace(createWorker);
    this.power = { perform };
    let first = true;
    try {
      first = storage?.getItem(FIRST_UNLOCK) !== 'true';
      const stored = storage?.getItem(RECORD);
      if (stored !== null && stored !== undefined) {
        const parsed = JSON.parse(stored);
        if (
          parsed?.user?.id !== 'yuzu' ||
          typeof parsed.user.name !== 'string' ||
          !Array.isArray(parsed.keys) ||
          (!parsed.password && parsed.user.demo !== true)
        )
          throw new Error('Invalid profile');
        const directory: Directory = parsed;
        if (
          directory.members &&
          (!Array.isArray(directory.members) ||
            directory.members.length > 15 ||
            directory.members.some(
              (m) =>
                !m.password ||
                m.user.id === 'yuzu' ||
                typeof m.user.name !== 'string' ||
                !Array.isArray(m.keys),
            ))
        )
          throw new Error('Invalid user list');
        this.directory = directory;
      }
    } catch {
      this.broken = true;
      this.onWarning('Could not read the lock profile.');
    }
    this.firstVisit =
      first || this.broken || this.directory.automatic === false || this.record.user.id !== 'yuzu';
    this.publish();
    this.credentials.set(() => this.record.keys);
    const account = createValue(this.record.user);
    this.profile = {
      ...account,
      list: async () => this.accounts.state(),
      update: (user) => {
        const next = {
          ...this.record.user,
          name: user.name.trim().slice(0, 64) || 'Yuzu',
          avatar: user.avatar,
          color: user.color,
          art: user.art,
        };
        this.save({ ...this.record, user: next });
        account.set(() => next);
      },
    };
    this.refresh = (user) => account.set(() => user);
  }
  private readonly refresh: (user: Account) => void;
  private publish() {
    this.accounts.set(() => [
      this.directory.user,
      ...(this.directory.members ?? []).map((m) => m.user),
    ]);
    this.automatic.set(() => this.directory.automatic !== false);
  }
  private persist(next: Directory) {
    if (!this.storage || this.broken) throw new Error('Storage unavailable.');
    this.storage.setItem(RECORD, JSON.stringify(next));
    this.directory = next;
    this.publish();
  }
  private save(next: RecordData) {
    if (this.record === this.directory) this.persist({ ...this.directory, ...next });
    else
      this.persist({
        ...this.directory,
        members: this.directory.members?.map((m) => (m.user.id === next.user.id ? next : m)),
      });
  }
  isAdmin(id: string): boolean {
    const { user, members = [] } = this.directory;
    return id === user.id || members.some((m) => m.user.id === id && m.admin === true);
  }
  private async sealed(password: string): Promise<{ salt: string; hash: string }> {
    if (!password || password.length > 256)
      throw new Error('Choose a password of up to 256 characters.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return { hash: encode(await derive(password, salt)), salt: encode(salt.buffer) };
  }
  async addUser(id: string, name: string, password: string, current: string, admin = false) {
    const previous = this.directory;
    if (
      !this.isAdmin(this.record.user.id) ||
      !/^[a-z][a-z0-9-]{0,30}$/.test(id) ||
      !name.trim() ||
      name.length > 64 ||
      !password ||
      password.length > 256 ||
      this.accounts.state().length >= 16 ||
      this.accounts.state().some((a) => a.id === id)
    )
      throw new Error('Invalid user');
    await this.authorize(current);
    const secret = await this.sealed(password);
    if (this.directory !== previous) throw new Error('Profile changed. Try again.');
    const member = { user: { id, name: name.trim() }, keys: [], password: secret, admin };
    this.persist({ ...previous, members: [...(previous.members ?? []), member] });
  }
  async manage(
    current: string,
    action:
      | { remove: string }
      | { automatic: boolean }
      | { id: string; name?: string; admin?: boolean; password?: string },
  ) {
    const previous = this.directory;
    const own = this.record.user.id;
    if (!this.isAdmin(own)) throw new Error('Owner required');
    if ('remove' in action && action.remove === own) throw new Error('Owner required');
    await this.authorize(current);
    const secret =
      'id' in action && action.password !== undefined
        ? await this.sealed(action.password)
        : undefined;
    if (this.directory !== previous) throw new Error('Profile changed. Try again.');
    this.persist(
      'remove' in action
        ? { ...previous, members: previous.members?.filter((m) => m.user.id !== action.remove) }
        : 'automatic' in action
          ? { ...previous, automatic: action.automatic }
          : {
              ...previous,
              members: previous.members?.map((m) =>
                m.user.id === action.id
                  ? {
                      ...m,
                      user: { ...m.user, name: action.name?.trim().slice(0, 64) || m.user.name },
                      admin: action.admin ?? m.admin === true,
                      ...(secret ? { password: secret } : {}),
                    }
                  : m,
              ),
            },
    );
  }
  // This can only be called from the unlocked account pane. The login verifier always
  // authenticates the current session, even when another user's password is valid.
  async switchUser(id: string, password: string) {
    const before = this.directory;
    const next = id === before.user.id ? before : before.members?.find((m) => m.user.id === id);
    if (!next) throw new Error('Invalid user');
    const valid = next.password
      ? encode(await derive(password, decode(next.password.salt))) === next.password.hash
      : next.user.demo && password === DEMO_PASSWORD;
    if (!valid || this.directory !== before) throw new Error('Incorrect password.');
    this.persist({ ...before, active: id });
    this.credentials.set(() => next.keys);
    this.refresh(next.user);
  }
  async verify(user: string, password: string, signal: AbortSignal): Promise<Verdict> {
    if (this.broken) return { ok: false, reason: 'Profile unavailable', unavailable: true };
    const stored = this.record.password;
    const match = stored
      ? encode(await derive(password, decode(stored.salt))) === stored.hash
      : password === DEMO_PASSWORD;
    return !signal.aborted &&
      match &&
      user === this.record.user.id &&
      stored === this.record.password
      ? { ok: true }
      : { ok: false };
  }
  async authorize(current: string) {
    if (!(await this.verify(this.record.user.id, current, new AbortController().signal)).ok)
      throw new Error('Incorrect password.');
  }
  async change(current: string, next: string, hint: string) {
    await this.authorize(current);
    if (!next || next.length > 256) throw new Error('Choose a password of up to 256 characters.');
    if (hint.toLowerCase().includes(next.toLowerCase()))
      throw new Error('Choose a hint without the password.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const previous = this.record;
    const hash = encode(await derive(next, salt));
    if (previous !== this.record) throw new Error('Profile changed. Try again.');
    const user = { ...this.record.user, demo: false, hint: hint.slice(0, 96) };
    this.save({ ...this.record, user, password: { hash, salt: encode(salt.buffer) } });
    this.refresh(user);
  }
  async saveKeys(current: string, keys: readonly Passkey[]) {
    await this.authorize(current);
    this.save({ ...this.record, keys });
    this.credentials.set(() => keys);
  }
  biometrics(): readonly BiometricAdapter[] {
    const methods: BiometricAdapter[] = [];
    if (this.face?.enabled) methods.push(this.face);
    if (this.demoSensor && this.record.user.demo)
      methods.push({ factor: 'fingerprint', automatic: false, scan: async () => ({ ok: true }) });
    else if (this.record.keys.length) methods.push(new PlatformCredentials(this.record.keys));
    return methods;
  }
  securityEvent(factor: 'face' | 'fingerprint' | 'password') {
    try {
      this.storage?.setItem(
        'os.lockscreen.last_lockout',
        JSON.stringify({ at: Date.now(), factor }),
      );
      if (factor === 'face') this.face?.configure({ blocked: true });
    } catch {
      this.onWarning('Could not record local biometric lockout.');
    }
  }
  confirmed(factor: 'face' | 'fingerprint' | 'password') {
    if (factor === 'face' || !this.face?.enabled) return;
    try {
      this.face.configure({
        last: Date.now(),
        ...(factor === 'password' ? { blocked: false } : {}),
      });
    } catch {
      this.onWarning('Could not save authentication time.');
    }
  }
}
