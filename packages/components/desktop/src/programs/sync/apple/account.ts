/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../../core/value.js';
import type { Secret } from '../../host.js';
import { AppleError, AppleLine, NO_COOKIES, type AppleProblem, type AppleWire } from './line.js';
import { readAppleSession, type AppleSession } from './session.js';
import {
  AppleSignIn,
  openSession,
  SETUP,
  validateSession,
  type ApplePhone,
  type AppleStep,
} from './sign-in.js';

/** The place for the session. It tells when another program has written it. */
export interface AppleKeep extends Secret {
  readonly watch?: (changed: () => void) => () => void;
  /** True when backed by an OS encrypted keyring (Secret Service / Keychain / Credential Manager). */
  readonly secure?: boolean;
}

export interface AppleAccountState {
  /** 'wait' until the keyring has answered. */
  readonly step: 'wait' | 'out' | 'code' | 'in';
  /** Something is asked of Apple now. */
  readonly busy: boolean;
  readonly address: string;
  readonly name: string;
  /** Where the code went. */
  readonly to: 'device' | 'phone';
  readonly phones: readonly ApplePhone[];
  /** True when credentials are saved in the OS keyring and can reconnect with one click. */
  readonly savedCredentials?: boolean;
  /** True when backed by an OS encrypted keyring. */
  readonly secureKeyring?: boolean;
  readonly problem?: AppleProblem;
}

const OUT: AppleAccountState = {
  step: 'out',
  busy: false,
  address: '',
  name: '',
  to: 'device',
  phones: [],
};
/** Statuses with which a service says that it does not know the session any more. */
const STALE = new Set([401, 403, 421, 450]);
/** The site tells its version with each question, and the services want one. */
const BUILD = { clientBuildNumber: '2534Project66', clientMasteringNumber: '2534B22' };
const KEEP_ALIVE_MS = 14 * 60_000;
const VALIDATE_MIN_AGE_MS = 11 * 60_000;
const SRP_COOLDOWN_MS = 12 * 60 * 60_000;
const COOKIE_PERSIST_DEBOUNCE_MS = 1500;

type RenewOutcome = 'synced' | 'validated' | 'reauthed' | 'srp';
type RenewLevel = 'validate' | 'open' | 'srp';

const unrefTimer = (timer: unknown): void => {
  if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') timer.unref();
};

/** The Apple Account of the person at this computer, one for all programs. */
export class AppleAccount {
  readonly state = createValue<AppleAccountState>({ ...OUT, step: 'wait' });
  private session: AppleSession | undefined;
  private kept: string | null = null;
  private allowed = true;
  private begun: AppleSignIn | undefined;
  private pendingPassword: string | undefined;
  private renewal: Promise<RenewOutcome> | undefined;
  private persistTimer: ReturnType<typeof setTimeout> | undefined;
  private autoTried = false;

  constructor(
    private readonly keep: AppleKeep,
    private readonly report: (error: unknown) => void,
    private readonly wire: AppleWire = {},
  ) {}

  /** Reads what is kept, follows cross-process updates, and keeps active sessions rotated. */
  start(): () => void {
    const read = (): void => {
      this.read().catch((error: unknown) => {
        this.report(error);
        this.state.set((s) => (s.step === 'wait' ? { ...OUT, secureKeyring: Boolean(this.keep.secure) } : s));
      });
    };
    read();
    const unwatch = this.keep.watch?.(read);
    const keepAlive = setInterval(() => {
      void this.keepAliveTick();
    }, KEEP_ALIVE_MS);
    unrefTimer(keepAlive);
    return () => {
      unwatch?.();
      clearInterval(keepAlive);
      if (this.persistTimer !== undefined) {
        clearTimeout(this.persistTimer);
        this.persistTimer = undefined;
      }
    };
  }

  /** Tells the address whenever another account comes, and nothing when none is left. */
  follow(changed: (address: string) => void): () => void {
    let before = '';
    const look = (): void => {
      const { step, address } = this.state.state();
      const now = step === 'in' ? address : '';
      if (now === before) return;
      before = now;
      changed(now);
    };
    look();
    return this.state.subscribe(look);
  }

  private async read(): Promise<void> {
    const text = await this.keep.get();
    if (text === this.kept && this.state.state().step !== 'wait') return;
    this.kept = text;
    // Someone in the middle of a sign-in here is not disturbed.
    if (this.begun) return;
    const loaded = readAppleSession(text);
    this.show(loaded);
    if (!this.autoTried && this.allowed && loaded && !loaded.token && this.canAutoSrp(loaded)) {
      this.autoTried = true;
      void this.signInSaved().catch(() => undefined);
    }
  }

  private async keepAliveTick(): Promise<void> {
    if (!this.allowed || this.begun || this.renewal) return;
    const fresh = readAppleSession(await this.keep.get().catch(() => null));
    if (fresh?.token && (fresh.validatedAt ?? 0) > (this.session?.validatedAt ?? 0)) {
      this.session = fresh;
    }
    const { session } = this;
    if (!session?.token || !session.cookies.icloud) return;
    if (Date.now() - (session.validatedAt ?? 0) < VALIDATE_MIN_AGE_MS) return;
    try {
      const next = await validateSession(new AppleLine(this.wire, session.cookies), session);
      this.session = next;
      await this.write(next);
    } catch {
      // Keep-alive is opportunistic; real service calls run the recovery waterfall.
    }
  }

  /** Whether this program may use the account. Without it there is none for the program. */
  allow(on: boolean): void {
    if (on === this.allowed) return;
    this.allowed = on;
    if (this.state.state().step !== 'wait') this.show(this.session);
  }

  private show(session: AppleSession | undefined, problem?: AppleProblem): void {
    this.session = session;
    const secureKeyring = Boolean(this.keep.secure);
    const savedCredentials = Boolean(secureKeyring && session?.address && session.password);
    this.state.set(() => ({
      ...OUT,
      step: session?.token && this.allowed ? 'in' : 'out',
      address: session?.address ?? '',
      name: session?.name ?? '',
      savedCredentials,
      secureKeyring,
      ...(problem ? { problem } : {}),
    }));
  }

  private async write(session: AppleSession | undefined): Promise<void> {
    if (this.persistTimer !== undefined) {
      clearTimeout(this.persistTimer);
      this.persistTimer = undefined;
    }
    const text = session ? JSON.stringify(session) : null;
    this.kept = text;
    await this.keep.set(text);
  }

  private schedulePersist(): void {
    if (this.persistTimer !== undefined) return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = undefined;
      if (this.session?.token) void this.write(this.session).catch(this.report);
    }, COOKIE_PERSIST_DEBOUNCE_MS);
    unrefTimer(this.persistTimer);
  }

  /** Runs one step, and tells what went wrong with it. */
  private async run(step: () => Promise<void>): Promise<void> {
    if (this.state.state().busy) return;
    this.state.set((s) => ({ ...s, busy: true, problem: undefined }));
    try {
      await step();
      this.state.set((s) => ({ ...s, busy: false }));
    } catch (error) {
      this.report(error);
      const problem = error instanceof AppleError ? error.problem : 'server';
      this.state.set((s) => ({ ...s, busy: false, problem }));
    }
  }

  private async go(step: AppleStep): Promise<void> {
    if (step.kind === 'in') {
      const password = this.keep.secure
        ? (this.pendingPassword ?? this.session?.password)
        : undefined;
      const saved: AppleSession = {
        ...step.session,
        trust: step.session.trust || (this.session?.address === step.session.address ? this.session.trust : ''),
        lastSrpAt: Date.now(),
        ...(password ? { password } : {}),
      };
      this.begun = undefined;
      this.pendingPassword = undefined;
      this.show(saved);
      await this.write(saved);
      return;
    }
    this.state.set((s) => ({ ...s, step: 'code', to: step.to, phones: step.phones }));
  }

  /** Signs in with credentials; when backed by a secure OS keyring, retains credentials for silent renewal. */
  signIn(address: string, password: string): Promise<void> {
    return this.run(async () => {
      const clean = address.trim();
      const same = this.session?.address === clean ? this.session : undefined;
      this.pendingPassword = this.keep.secure ? password : undefined;
      this.state.set((s) => ({ ...s, address: clean }));
      const signIn = new AppleSignIn(
        clean,
        this.wire,
        same?.trust ?? '',
        same?.client,
        same ? { apple: same.cookies.apple, icloud: '' } : NO_COOKIES,
      );
      try {
        const step = await signIn.begin(password);
        this.begun = signIn;
        await this.go(step);
      } catch (error) {
        this.pendingPassword = undefined;
        throw error;
      }
    });
  }

  /** Reconnects using encrypted keyring credentials without re-prompting. */
  signInSaved(): Promise<void> {
    const creds = this.savedLogin();
    return creds ? this.signIn(creds.address, creds.password) : Promise.resolve();
  }

  /** Saved OS keyring credentials for sibling native daemons (`yuzu-apple-authd`). */
  savedLogin(): { readonly address: string; readonly password: string } | null {
    if (!this.keep.secure || !this.session?.address || !this.session.password) return null;
    return { address: this.session.address, password: this.session.password };
  }

  enter(code: string): Promise<void> {
    return this.run(async () => {
      if (this.begun) await this.go({ kind: 'in', session: await this.begun.enter(code) });
    });
  }

  /** Has a new code shown on the devices. */
  again(): Promise<void> {
    return this.run(async () => {
      if (this.begun) await this.go(await this.begun.again());
    });
  }

  /** Has the code sent to a phone. */
  text(phone: number): Promise<void> {
    return this.run(async () => {
      if (this.begun) await this.go(await this.begun.text(phone));
    });
  }

  cancel(): void {
    this.begun = undefined;
    this.pendingPassword = undefined;
    this.show(this.session);
  }

  signOut(): Promise<void> {
    return this.run(async () => {
      const { session } = this;
      this.begun = undefined;
      this.pendingPassword = undefined;
      this.show(undefined);
      await this.write(undefined);
      if (!session?.token) return;
      const line = new AppleLine(this.wire, session.cookies);
      // It is forgotten here in any case; Apple is only told of it.
      await line
        .ask(`${SETUP}/logout`, {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain', Origin: 'https://www.icloud.com' },
          body: { trustBrowser: false, allBrowsers: false },
        })
        .catch(this.report);
    });
  }

  /** Whether this account has the service. */
  has(service: string): boolean {
    return this.allowed && Boolean(this.session?.token && this.session.services[service]);
  }

  /** The address by which a file of the account is loaded. */
  reach(url: string): string {
    return new AppleLine(this.wire).reach(url);
  }

  /** A file of the account (attaches iCloud session cookies only on `.icloud.com` hosts). */
  async load(url: string): Promise<Uint8Array> {
    const icloud = /(^|\.)icloud\.com(\.cn)?$/i.test(new URL(url).hostname);
    const headers = icloud
      ? { Origin: 'https://www.icloud.com', Referer: 'https://www.icloud.com/', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15' }
      : undefined;
    const answer = await new AppleLine(this.wire, this.session?.cookies).ask(url, headers ? { headers } : {});
    if (!answer.ok) throw new AppleError('server', `file ${answer.status}`);
    return new Uint8Array(await answer.arrayBuffer());
  }

  private canAutoSrp(session: AppleSession | undefined, service?: string): boolean {
    if (!this.keep.secure || !session?.password) return false;
    // Apple expires the web Find My FMIP cookie after ~15–60 min even when main iCloud stays valid.
    const defaultCooldown = service === 'findme' ? 15 * 60_000 : SRP_COOLDOWN_MS;
    const cooldown = this.wire.srpCooldownMs ?? defaultCooldown;
    return Date.now() - (session.lastSrpAt ?? 0) >= cooldown;
  }

  /** Asks a service of iCloud, transparently renewing cookies or silently re-authenticating on expiry. */
  async ask(service: string, path: string, body?: unknown): Promise<unknown> {
    let last = await this.once(service, path, body);
    if (!STALE.has(last.status)) return this.answer(service, path, last);
    let achieved: RenewOutcome | undefined;
    for (const level of ['validate', 'open', 'srp'] as const) {
      if (level === 'open' && (achieved === 'reauthed' || achieved === 'srp')) continue;
      if (level === 'srp' && (achieved === 'srp' || !this.canAutoSrp(this.session, service))) break;
      achieved = await this.renew(level, service);
      last = await this.once(service, path, body);
      if (!STALE.has(last.status)) return this.answer(service, path, last);
    }
    if (achieved === 'reauthed' && (!this.keep.secure || !this.session?.password)) {
      throw this.end(`${service} ${last.status}`);
    }
    throw new AppleError('expired', `${service} ${last.status}`);
  }

  private async once(service: string, path: string, body: unknown): Promise<Response> {
    const { session } = this;
    const root = session?.services[service];
    if (!session?.token || root === undefined || !this.allowed)
      throw new AppleError('expired', `no ${service}`);
    const line = new AppleLine(this.wire, session.cookies);
    const about = new URLSearchParams({
      ...BUILD,
      clientId: session.client,
      dsid: session.person,
    });
    const answer = await line.ask(`${root}${path}${path.includes('?') ? '&' : '?'}${about}`, {
      ...(body === undefined ? {} : { method: 'POST', body }),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'text/plain',
        Origin: 'https://www.icloud.com',
        Referer: 'https://www.icloud.com/',
      },
    });
    if (
      this.session === session &&
      (line.cookies.icloud !== session.cookies.icloud || line.cookies.apple !== session.cookies.apple)
    ) {
      this.session = { ...session, cookies: line.cookies };
      this.schedulePersist();
    }
    return answer;
  }

  private async answer(service: string, path: string, answer: Response): Promise<unknown> {
    if (answer.ok) return answer.json();
    const problem = answer.status === 429 || answer.status === 503 ? 'busy' : 'server';
    throw new AppleError(problem, `${service}${path} ${answer.status}`);
  }

  private renew(level: RenewLevel, service?: string): Promise<RenewOutcome> {
    this.renewal ??= (async (): Promise<RenewOutcome> => {
      const { session } = this;
      if (!session?.token) throw new AppleError('expired', 'no session');

      const freshText = await this.keep.get().catch(() => null);
      const fresh = readAppleSession(freshText);
      const rotated =
        fresh?.token &&
        fresh.address === session.address &&
        (fresh.cookies.icloud !== session.cookies.icloud ||
          fresh.token !== session.token ||
          (fresh.validatedAt ?? 0) > (session.validatedAt ?? 0));
      if (level === 'validate' && rotated && fresh) {
        this.kept = freshText;
        this.session = fresh;
        return 'synced';
      }

      // Tier 1: rotate iCloud web cookies via `/setup/ws/1/validate` (no token/password/2FA needed).
      if (level === 'validate' && session.cookies.icloud) {
        try {
          const next = await validateSession(new AppleLine(this.wire, session.cookies), session);
          this.session = next;
          await this.write(next);
          return 'validated';
        } catch (error) {
          if (error instanceof AppleError && error.problem !== 'expired') throw error;
        }
      }

      // Tier 2: re-open services with current `dsWebAuthToken` + `trustToken`.
      if (level !== 'srp') {
        try {
          const next = await openSession(new AppleLine(this.wire, session.cookies), session);
          this.session = next;
          await this.write(next);
          return 'reauthed';
        } catch (error) {
          if (!(error instanceof AppleError) || error.problem !== 'expired') throw error;
        }
      }

      // Tier 3: silent SRP sign-in with keyring password + trust token (rate-limited to avoid sign-in alerts).
      if (this.canAutoSrp(session, service) && session.password) {
        const signIn = new AppleSignIn(session.address, this.wire, session.trust, session.client, {
          apple: session.cookies.apple,
          icloud: '',
        });
        try {
          const step = await signIn.begin(session.password);
          if (step.kind === 'in') {
            const next: AppleSession = {
              ...step.session,
              trust: step.session.trust || session.trust,
              password: session.password,
              lastSrpAt: Date.now(),
            };
            this.session = next;
            this.show(next);
            await this.write(next);
            return 'srp';
          }
          // Apple's ~60-day trust window expired: jump straight to 6-digit code, keep saved password.
          this.begun = signIn;
          this.pendingPassword = session.password;
          this.state.set((s) => ({ ...s, step: 'code', to: step.to, phones: step.phones, problem: undefined }));
          throw new AppleError('expired', '2fa required');
        } catch (error) {
          if (error instanceof AppleError && error.problem === 'password') {
            throw this.end(error.detail, 'password', true);
          }
          if (error instanceof AppleError && error.detail === '2fa required') throw error;
          if (error instanceof AppleError && error.problem !== 'expired') throw error;
        }
      }

      throw this.end('session expired');
    })().finally(() => {
      this.renewal = undefined;
    });
    return this.renewal;
  }

  private end(
    detail: string,
    problem: AppleProblem = 'expired',
    clearPassword = false,
  ): AppleError {
    const { session } = this;
    if (session?.token || clearPassword) {
      const base: AppleSession = session ?? {
        address: '', name: '', person: '', client: '', token: '', trust: '', country: '',
        cookies: NO_COOKIES, services: {},
      };
      const rest: AppleSession = {
        ...base,
        token: '',
        cookies: { apple: base.cookies.apple, icloud: '' },
        ...(clearPassword ? { password: undefined } : {}),
      };
      this.show(rest, problem);
      this.write(rest).catch(this.report);
    }
    return new AppleError(problem, detail);
  }
}
