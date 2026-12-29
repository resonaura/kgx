/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { osLog } from '../core/log/bus.js';
import { createValue } from '../core/value.js';
import type { Factor, LockPlatform, Verdict } from './ports.js';

export type LockState =
  | 'UNLOCKED'
  | 'LOCKING'
  | 'LOCKED_IDLE'
  | 'LOCKED_INPUT'
  | 'AUTH_VERIFYING'
  | 'AUTH_ERROR'
  | 'AUTH_LOCKOUT'
  | 'UNLOCKING';
export interface LockSnapshot {
  phase: LockState;
  failures: number;
  until: number;
  message: string;
  status: string;
  camera: boolean;
  hint: boolean;
  saver: boolean;
  blank: boolean;
}
const empty: LockSnapshot = {
  phase: 'UNLOCKED',
  failures: 0,
  until: 0,
  message: '',
  status: '',
  camera: false,
  hint: false,
  saver: false,
  blank: false,
};

/** Each credential attempt owns its cancellation token. Late replies can never release a later lock. */
export class LockScreenController {
  private readonly current = createValue(empty);
  readonly state = this.current.state;
  readonly subscribe = this.current.subscribe;
  private readonly active = new Map<Factor, AbortController>();
  private readonly failed = { face: 0, fingerprint: 0 };
  private timer?: ReturnType<typeof setTimeout>;
  private generation = 0;
  private awake = true;
  private passwordRequired: boolean;
  private accepting = false;

  constructor(readonly platform: LockPlatform) {
    this.passwordRequired =
      platform.env === 'native-wayland' && platform.passwordRequired !== false;
    if (platform.firstVisit && platform.env === 'web') this.patch({ phase: 'LOCKED_IDLE' });
  }
  private patch(change: Partial<LockSnapshot>) {
    this.current.set((before) => ({ ...before, ...change }));
  }
  private later(ms: number, task: () => void) {
    clearTimeout(this.timer);
    this.timer = setTimeout(task, ms);
  }
  private abort() {
    for (const attempt of this.active.values()) attempt.abort();
    this.active.clear();
    if (this.state().camera) this.patch({ camera: false });
  }
  start() {
    this.awake = true;
    this.listen();
    return () => {
      this.awake = false;
      this.abort();
      clearTimeout(this.timer);
    };
  }
  lock = (): void => {
    const { phase, saver } = this.state();
    if (phase !== 'UNLOCKED' && !saver) return;
    const id = ++this.generation;
    this.abort();
    this.patch({ ...empty, phase: 'LOCKING' });
    this.platform.surface.lock().then(
      () => {
        if (this.generation !== id) return;
        if (this.state().phase === 'LOCKING') this.patch({ phase: 'LOCKED_IDLE' });
        this.listen();
      },
      () => {
        if (this.generation === id)
          this.patch({ phase: 'AUTH_LOCKOUT', message: 'Could not secure the session.' });
      },
    );
  };
  /** A saver is dismissible until its deadline. Native surfaces are never used for that preview. */
  idle(saver: boolean, blank: boolean, locked: boolean) {
    if (locked) this.lock();
    if (this.state().phase === 'UNLOCKED' && saver && this.platform.env === 'web')
      this.patch({ phase: 'LOCKED_IDLE', saver: true });
    if (this.state().blank !== blank) {
      this.patch({ blank });
      this.visibility(!blank);
    }
  }
  wake() {
    if (this.state().saver) this.patch(empty);
    else if (this.state().blank) this.patch({ blank: false });
    if (!this.awake) this.visibility(true);
  }
  visibility(awake: boolean) {
    this.awake = awake;
    if (awake) this.listen();
    else {
      for (const factor of ['face', 'fingerprint'] as const) {
        this.active.get(factor)?.abort();
        this.active.delete(factor);
      }
      this.patch({ status: '', camera: false });
    }
  }
  input() {
    const { phase, saver } = this.state();
    if (saver) return this.wake();
    if (phase === 'LOCKED_IDLE' || (phase === 'LOCKING' && this.platform.env === 'web'))
      this.patch({ phase: 'LOCKED_INPUT', message: '' });
  }
  hint() {
    this.patch({ hint: !this.state().hint });
  }
  escape() {
    const { phase } = this.state();
    if (
      !['LOCKED_IDLE', 'LOCKED_INPUT', 'AUTH_VERIFYING', 'AUTH_ERROR'].includes(phase) ||
      this.accepting
    )
      return;
    this.abort();
    clearTimeout(this.timer);
    this.patch({ phase: 'LOCKED_IDLE', status: '', message: '', hint: false });
  }
  submit(password: string, user = this.platform.profile.state().id) {
    if (!password || this.state().phase !== 'LOCKED_INPUT' || this.accepting) return;
    this.patch({ phase: 'AUTH_VERIFYING', message: '' });
    this.attempt('password', (signal) => this.platform.auth.verify(user, password, signal));
  }
  private listen() {
    for (const method of this.platform.biometrics()) if (method.automatic) this.scan(method.factor);
  }
  scan(factor: 'fingerprint' | 'face') {
    const { phase, saver, blank } = this.state();
    if (
      !this.awake ||
      this.accepting ||
      this.passwordRequired ||
      this.failed[factor] >= 3 ||
      blank ||
      saver ||
      !['LOCKED_IDLE', 'LOCKED_INPUT', 'AUTH_VERIFYING', 'AUTH_ERROR'].includes(phase) ||
      this.active.has(factor)
    )
      return;
    const method = this.platform.biometrics().find((m) => m.factor === factor);
    if (!method) return;
    this.attempt(factor, (signal) =>
      method.scan(signal, (status, camera) => {
        if (this.active.get(factor)?.signal === signal)
          if (
            this.state().status !== status ||
            (factor === 'face' && this.state().camera !== camera)
          )
            this.patch({ status, ...(factor === 'face' ? { camera } : {}) });
      }),
    );
  }
  private attempt(factor: Factor, run: (signal: AbortSignal) => Promise<Verdict>) {
    const token = new AbortController();
    this.active.set(factor, token);
    const finish = (result: Verdict) => {
      if (this.active.get(factor) !== token || this.accepting) return;
      this.active.delete(factor);
      osLog.write({
        level: result.ok ? 'default' : 'error',
        process: 'Lock Screen',
        subsystem: 'com.kazumigx.yuzuos',
        category: 'auth',
        message: `${factor}: ${result.ok ? 'accepted' : result.unavailable ? 'unavailable' : 'refused'}`,
      });
      if (factor === 'face') this.patch({ camera: false });
      if (result.ok) {
        this.accepting = true;
        this.abort();
        clearTimeout(this.timer);
        if (factor === 'password') {
          this.passwordRequired = false;
          this.failed.face = 0;
        }
        this.platform.confirmed?.(factor);
        this.failed.fingerprint = 0;
        this.patch({ ...empty, phase: 'UNLOCKING' });
        this.later(360, () => {
          this.platform.surface.unlock().then(
            () => {
              this.accepting = false;
              this.patch(empty);
            },
            () => {
              this.accepting = false;
              this.patch({ phase: 'LOCKED_INPUT', message: 'Unlock failed. Try again.' });
            },
          );
        });
      } else if (result.retryMs && result.retryMs > 0) {
        this.abort();
        this.patch({
          phase: 'AUTH_LOCKOUT',
          status: '',
          message: result.reason ?? '',
          until: Date.now() + result.retryMs,
        });
        this.later(result.retryMs, () =>
          this.patch({ phase: 'LOCKED_INPUT', until: 0, message: '' }),
        );
      } else if (factor === 'password') {
        const failures = this.state().failures + (result.unavailable ? 0 : 1);
        this.patch({
          phase: 'AUTH_ERROR',
          failures,
          message: result.reason ?? 'Incorrect password',
        });
        this.later(420, () => this.patch({ phase: 'LOCKED_INPUT', hint: failures >= 3 }));
      } else {
        if (!result.unavailable) this.failed[factor] = result.spoof ? 3 : this.failed[factor] + 1;
        const blocked = this.failed[factor] >= 3;
        if (blocked) this.platform.securityEvent?.(factor);
        this.patch({
          status: blocked ? 'Your password is required' : (result.reason ?? 'Try again'),
        });
        this.input();
      }
    };
    run(token.signal).then(finish, () =>
      finish({ ok: false, unavailable: true, reason: 'Authentication unavailable' }),
    );
  }
}
