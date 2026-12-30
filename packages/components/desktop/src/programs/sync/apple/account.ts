/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { createValue } from '../../../core/value.js';
import type { Secret } from '../../host.js';
import { AppleError, AppleLine, type AppleProblem, type AppleWire } from './line.js';
import { readAppleSession, type AppleSession } from './session.js';
import { AppleSignIn, openSession, SETUP, type ApplePhone, type AppleStep } from './sign-in.js';

/** The place for the session. It tells when another program has written it. */
export interface AppleKeep extends Secret {
  readonly watch?: (changed: () => void) => () => void;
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

/** The Apple Account of the person at this computer, one for all programs. */
export class AppleAccount {
  readonly state = createValue<AppleAccountState>({ ...OUT, step: 'wait' });
  private session: AppleSession | undefined;
  private kept: string | null = null;
  private allowed = true;
  private begun: AppleSignIn | undefined;
  private renewal: Promise<void> | undefined;

  constructor(
    private readonly keep: AppleKeep,
    private readonly report: (error: unknown) => void,
    private readonly wire: AppleWire = {},
  ) {}

  /** Reads what is kept, and follows it. */
  start(): () => void {
    const read = (): void => {
      this.read().catch((error: unknown) => {
        this.report(error);
        this.state.set((s) => (s.step === 'wait' ? OUT : s));
      });
    };
    read();
    return this.keep.watch?.(read) ?? (() => undefined);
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
    this.show(readAppleSession(text));
  }

  /** Whether this program may use the account. Without it there is none for the program. */
  allow(on: boolean): void {
    if (on === this.allowed) return;
    this.allowed = on;
    if (this.state.state().step !== 'wait') this.show(this.session);
  }

  private show(session: AppleSession | undefined, problem?: AppleProblem): void {
    this.session = session;
    this.state.set(() => ({
      ...OUT,
      step: session?.token && this.allowed ? 'in' : 'out',
      address: session?.address ?? '',
      name: session?.name ?? '',
      ...(problem ? { problem } : {}),
    }));
  }

  private async write(session: AppleSession | undefined): Promise<void> {
    const text = session ? JSON.stringify(session) : null;
    this.kept = text;
    await this.keep.set(text);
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
      this.begun = undefined;
      this.show(step.session);
      await this.write(step.session);
      return;
    }
    this.state.set((s) => ({ ...s, step: 'code', to: step.to, phones: step.phones }));
  }

  /** The password is used for this one sign-in and is not kept. */
  signIn(address: string, password: string): Promise<void> {
    return this.run(async () => {
      const clean = address.trim();
      const before = this.session?.address === clean ? this.session.trust : '';
      this.state.set((s) => ({ ...s, address: clean }));
      const signIn = new AppleSignIn(clean, this.wire, before);
      const step = await signIn.begin(password);
      this.begun = signIn;
      await this.go(step);
    });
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
    this.show(this.session);
  }

  signOut(): Promise<void> {
    return this.run(async () => {
      const { session } = this;
      this.begun = undefined;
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

  /** A file of the account. Its address opens it by itself. */
  async load(url: string): Promise<Uint8Array> {
    const answer = await new AppleLine(this.wire).ask(url);
    if (!answer.ok) throw new AppleError('server', `file ${answer.status}`);
    return new Uint8Array(await answer.arrayBuffer());
  }

  /** Asks a service of iCloud. A session that ran out is opened anew once, without a password. */
  async ask(service: string, path: string, body?: unknown): Promise<unknown> {
    const first = await this.once(service, path, body);
    if (!STALE.has(first.status)) return this.answer(service, path, first);
    await this.renew();
    const second = await this.once(service, path, body);
    if (STALE.has(second.status)) throw this.end(`${service} ${second.status}`);
    return this.answer(service, path, second);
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
    if (this.session === session) this.session = { ...session, cookies: line.cookies };
    return answer;
  }

  private async answer(service: string, path: string, answer: Response): Promise<unknown> {
    if (answer.ok) return answer.json();
    const problem = answer.status === 429 || answer.status === 503 ? 'busy' : 'server';
    throw new AppleError(problem, `${service}${path} ${answer.status}`);
  }

  private renew(): Promise<void> {
    this.renewal ??= (async () => {
      const { session } = this;
      if (!session?.token) throw new AppleError('expired', 'no session');
      try {
        const next = await openSession(new AppleLine(this.wire, session.cookies), session);
        this.session = next;
        await this.write(next);
      } catch (error) {
        if (error instanceof AppleError && error.problem === 'expired')
          throw this.end(error.detail);
        throw error;
      }
    })().finally(() => {
      this.renewal = undefined;
    });
    return this.renewal;
  }

  /** The session is over. The trust stays, so that the next sign-in asks for no code. */
  private end(detail: string): AppleError {
    const { session } = this;
    if (session?.token) {
      const rest: AppleSession = { ...session, token: '', cookies: { apple: '', icloud: '' } };
      this.show(rest, 'expired');
      this.write(rest).catch(this.report);
    }
    return new AppleError('expired', detail);
  }
}
