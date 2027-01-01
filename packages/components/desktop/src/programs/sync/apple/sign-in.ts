/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  AppleError,
  AppleLine,
  NO_COOKIES,
  type AppleCookies,
  type AppleProblem,
  type AppleWire,
} from './line.js';
import {
  SRP_N_BYTES,
  base64ToBytes,
  bigIntToBytes,
  bytesToBase64,
  bytesToBigInt,
  computeAppleSrpProofs,
  generateSrpEphemeral,
  type AppleSrpProtocol,
} from './srp.js';
import type { AppleSession } from './session.js';

/** The number by which the site of iCloud names itself. It is public: every browser sends it. */
const SITE = 'd39ba9916b7251055b22c7f910e2ea796ee65e98b2ddecea8f5dde8d9d1a815d';
const AUTH = 'https://idmsa.apple.com/appleauth/auth';
const HOME = 'https://www.icloud.com';
export const SETUP = 'https://setup.icloud.com/setup/ws/1';
const TOLD = {
  scnt: 'scnt',
  'x-apple-id-session-id': 'id',
  'x-apple-session-token': 'token',
  'x-apple-twosv-trust-token': 'trust',
  'x-apple-id-account-country': 'country',
} as const;

/** A phone number to which a code can be sent. Apple tells only its last digits. */
export interface ApplePhone {
  readonly id: number;
  readonly number: string;
}

export type AppleStep =
  | { readonly kind: 'in'; readonly session: AppleSession }
  | {
      readonly kind: 'code';
      readonly to: 'device' | 'phone';
      readonly phones: readonly ApplePhone[];
    };

const object = (value: unknown): object =>
  typeof value === 'object' && value !== null ? value : {};
const at = (value: unknown, ...path: readonly string[]): unknown =>
  path.reduce<unknown>((found, key) => Reflect.get(object(found), key), value);
const textOf = (value: unknown): string => (typeof value === 'string' ? value : '');
const jsonOf = async (answer: Response): Promise<unknown> => {
  try {
    return await answer.json();
  } catch {
    // Some answers are pages or nothing at all, and only their status counts.
    return undefined;
  }
};
/** The number of the first thing that Apple finds wrong. */
const errorIn = (body: unknown): string => {
  const errors = at(body, 'serviceErrors') ?? at(body, 'service_errors');
  return Array.isArray(errors) ? String(at(errors[0], 'code') ?? '') : '';
};
const phonesIn = (body: unknown): readonly ApplePhone[] => {
  const list =
    at(body, 'trustedPhoneNumbers') ?? at(body, 'phoneNumberVerification', 'trustedPhoneNumbers');
  const one = at(body, 'trustedPhoneNumber');
  const given: readonly unknown[] = Array.isArray(list) ? list : one === undefined ? [] : [one];
  return given.flatMap((phone) => {
    const id = at(phone, 'id');
    const number = textOf(at(phone, 'numberWithDialCode')) || textOf(at(phone, 'obfuscatedNumber'));
    return typeof id === 'number' ? [{ id, number }] : [];
  });
};

/** One sign-in, from the password to the session. */
export class AppleSignIn {
  private readonly line: AppleLine;
  private readonly frame: string;
  private told: Partial<Record<(typeof TOLD)[keyof typeof TOLD], string>> = {};
  private phones: readonly ApplePhone[] = [];
  /** The phone that got the code, when no device did. */
  private phone: ApplePhone | undefined;

  constructor(
    private readonly address: string,
    wire: AppleWire = {},
    /** With what an earlier session was trusted no code is asked again. */
    private readonly trust = '',
    frame: string = crypto.randomUUID(),
    cookies: AppleCookies = NO_COOKIES,
  ) {
    this.line = new AppleLine(wire, cookies);
    this.frame = frame.startsWith('auth-') ? frame : `auth-${frame}`;
  }

  private async ask(
    path: string,
    init: { readonly method?: string; readonly body?: unknown; readonly from?: string } = {},
  ): Promise<{ readonly status: number; readonly body: unknown }> {
    const from = init.from ?? 'https://idmsa.apple.com';
    const answer = await this.line.ask(`${AUTH}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Origin: from,
        Referer: `${from}/`,
        'X-Apple-Widget-Key': SITE,
        'X-Apple-OAuth-Client-Id': SITE,
        'X-Apple-OAuth-Client-Type': 'firstPartyAuth',
        'X-Apple-OAuth-Redirect-URI': HOME,
        'X-Apple-OAuth-Require-Grant-Code': 'true',
        'X-Apple-OAuth-Response-Mode': 'web_message',
        'X-Apple-OAuth-Response-Type': 'code',
        'X-Apple-OAuth-State': this.frame,
        'X-Apple-Frame-Id': this.frame,
        ...(this.told.scnt ? { scnt: this.told.scnt } : {}),
        ...(this.told.id ? { 'X-Apple-ID-Session-Id': this.told.id } : {}),
      },
    });
    for (const [name, key] of Object.entries(TOLD)) {
      const value = answer.headers.get(name);
      if (value) this.told[key] = value;
    }
    const body = await jsonOf(answer);
    if (answer.status >= 500 || answer.status === 429)
      throw new AppleError(answer.status === 429 ? 'busy' : 'server', `${path} ${answer.status}`);
    return { status: answer.status, body };
  }

  async begin(password: string): Promise<AppleStep> {
    const { a, A } = generateSrpEphemeral();
    const first = await this.ask('/signin/init', {
      method: 'POST',
      body: {
        a: bytesToBase64(bigIntToBytes(A, SRP_N_BYTES)),
        accountName: this.address,
        protocols: ['s2k', 's2k_fo'],
      },
    });
    const [protocol, salt, iterations, b] = (['protocol', 'salt', 'iteration', 'b'] as const).map(
      (key) => at(first.body, key),
    );
    if (
      first.status !== 200 ||
      typeof iterations !== 'number' ||
      typeof salt !== 'string' ||
      typeof b !== 'string'
    )
      throw new AppleError('password', `/signin/init ${first.status} ${errorIn(first.body)}`);
    const kind: AppleSrpProtocol = protocol === 's2k_fo' ? 's2k_fo' : 's2k';
    const proofs = await computeAppleSrpProofs({
      accountName: this.address,
      password,
      protocol: kind,
      salt: base64ToBytes(salt),
      iterations,
      clientPrivateA: a,
      clientPublicA: A,
      serverPublicB: bytesToBigInt(base64ToBytes(b)),
    });
    const second = await this.ask('/signin/complete?isRememberMeEnabled=true', {
      method: 'POST',
      body: {
        accountName: this.address,
        c: at(first.body, 'c'),
        m1: bytesToBase64(proofs.M1),
        m2: bytesToBase64(proofs.M2),
        rememberMe: true,
        trustTokens: this.trust ? [this.trust] : [],
      },
    });
    if (second.status === 409) return this.askCode();
    if (second.status !== 200) throw this.refused('/signin/complete', second);
    return { kind: 'in', session: await this.finish() };
  }

  private refused(path: string, { status, body }: { status: number; body: unknown }): AppleError {
    const code = errorIn(body);
    let problem: AppleProblem = 'password';
    if (code === '-20209' || code === '-20283') problem = 'locked';
    else if (status === 412) problem = 'terms';
    return new AppleError(problem, `${path} ${status} ${code}`);
  }

  /** Finds out how the code comes without invalidating the trusted-device push already sent. */
  private async askCode(): Promise<AppleStep> {
    const { body } = await this.ask('');
    if (at(body, 'fsaChallenge') !== undefined) throw new AppleError('key', 'fsaChallenge');
    this.phones = phonesIn(body);
    if (at(body, 'noTrustedDevices') === true && this.phones[0])
      return this.text(this.phones[0].id);
    // `/signin/complete` (409) already dispatches the 2FA notification to trusted devices.
    // Calling `PUT /verify/trusteddevice/securitycode` here would invalidate that first code.
    this.phone = undefined;
    return this.step();
  }

  private step(): AppleStep {
    return { kind: 'code', to: this.phone ? 'phone' : 'device', phones: this.phones };
  }

  /** Shows a new code on the devices of the account. */
  async again(): Promise<AppleStep> {
    const { status } = await this.ask('/verify/trusteddevice/securitycode', { method: 'PUT' });
    // Devices show one by themselves too, so a refusal is no reason to stop.
    if (status >= 400 && status !== 409 && status !== 412 && status !== 405)
      throw new AppleError(status === 423 ? 'busy' : 'server', `securitycode ${status}`);
    this.phone = undefined;
    return this.step();
  }

  /** Sends a code to a phone number of the account. */
  async text(id: number): Promise<AppleStep> {
    const phone = this.phones.find((one) => one.id === id);
    if (!phone) return this.step();
    const { status, body } = await this.ask('/verify/phone', {
      method: 'PUT',
      body: { phoneNumber: { id }, mode: 'sms' },
    });
    if (status >= 400 && status !== 409 && status !== 412)
      throw new AppleError(status === 423 ? 'busy' : 'server', `phone ${status} ${errorIn(body)}`);
    this.phone = phone;
    return this.step();
  }

  async enter(code: string): Promise<AppleSession> {
    const digits = code.replaceAll(/\D/g, '');
    const { phone } = this;
    const { status, body } = await this.ask(
      phone ? '/verify/phone/securitycode' : '/verify/trusteddevice/securitycode',
      {
        method: 'POST',
        body: {
          securityCode: { code: digits },
          ...(phone ? { phoneNumber: { id: phone.id }, mode: 'sms' } : {}),
        },
      },
    );
    const errCode = errorIn(body);
    const validFlag = at(body, 'securityCode', 'valid');
    // Apple returns 200/204, 412 (repair/terms), or 409 with valid=true or without serviceErrors
    // (e.g. EDP / HSA2 conflict payloads) when the 6-digit code was accepted.
    const acceptedConflict =
      status === 409 &&
      errCode === '' &&
      validFlag !== false &&
      (validFlag === true ||
        Boolean(this.told.token) ||
        at(body, 'hasTrustedDevices') !== undefined ||
        at(body, 'authType') !== undefined);
    const right = status < 300 || acceptedConflict || status === 412;
    if (!right) {
      let problem: AppleProblem = 'code';
      if (errCode === '-21655' || errCode === '-21656' || status === 423) problem = 'busy';
      else if (errCode === '-20209' || errCode === '-20283') problem = 'locked';
      else if (status === 401 || status === 403 || errCode === '-20101') problem = 'expired';
      throw new AppleError(problem, `securitycode ${status} ${errCode}`);
    }
    const trusted = await this.ask('/2sv/trust');
    if (trusted.status >= 400) throw this.refused('/2sv/trust', trusted);
    return this.finish();
  }

  private finish(): Promise<AppleSession> {
    const { token = '', trust = this.trust, country = '' } = this.told;
    if (!token) throw new AppleError('server', 'no session token');
    return openSession(this.line, {
      address: this.address,
      client: this.frame,
      token,
      trust,
      country,
    });
  }
}

function readWebservices(body: unknown): Readonly<Record<string, string>> {
  return Object.fromEntries(
    Object.entries(object(at(body, 'webservices'))).flatMap(([name, service]) => {
      const url = textOf(at(service, 'url')).replace(/\/+$/, '');
      return url && at(service, 'status') !== 'inactive' ? [[name, url]] : [];
    }),
  );
}

/** Validates and rotates existing iCloud web cookies without needing `dsWebAuthToken` or 2FA. */
export async function validateSession(
  line: AppleLine,
  given: AppleSession,
): Promise<AppleSession> {
  const answer = await line.ask(`${SETUP}/validate`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'text/plain',
      Origin: HOME,
      Referer: `${HOME}/`,
    },
    body: {},
  });
  const body = await jsonOf(answer);
  if (!answer.ok) {
    const problem = answer.status >= 500 ? 'server' : 'expired';
    throw new AppleError(problem, `validate ${answer.status}`);
  }
  if (at(body, 'termsUpdateNeeded') === true) throw new AppleError('terms', 'termsUpdateNeeded');
  const services = readWebservices(body);
  return {
    ...given,
    token: answer.headers.get('x-apple-session-token') || given.token,
    trust: answer.headers.get('x-apple-twosv-trust-token') || given.trust,
    name: textOf(at(body, 'dsInfo', 'fullName')) || given.name,
    person: String(at(body, 'dsInfo', 'dsid') ?? given.person),
    cookies: line.cookies,
    services: Object.keys(services).length > 0 ? services : given.services,
    validatedAt: Date.now(),
  };
}

/** Opens the services of iCloud by what the sign-in gave. No password is needed for it. */
export async function openSession(
  line: AppleLine,
  given: Pick<AppleSession, 'address' | 'client' | 'token' | 'trust' | 'country' | 'password'>,
): Promise<AppleSession> {
  const answer = await line.ask(`${SETUP}/accountLogin`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Origin: HOME,
      Referer: `${HOME}/`,
    },
    body: {
      accountCountryCode: given.country,
      dsWebAuthToken: given.token,
      extended_login: true,
      trustToken: given.trust,
    },
  });
  const body = await jsonOf(answer);
  if (!answer.ok) {
    const problem = answer.status >= 500 ? 'server' : 'expired';
    throw new AppleError(problem, `accountLogin ${answer.status}`);
  }
  if (at(body, 'termsUpdateNeeded') === true) throw new AppleError('terms', 'termsUpdateNeeded');
  const services = readWebservices(body);
  return {
    ...given,
    token: answer.headers.get('x-apple-session-token') || given.token,
    trust: answer.headers.get('x-apple-twosv-trust-token') || given.trust,
    name: textOf(at(body, 'dsInfo', 'fullName')),
    person: String(at(body, 'dsInfo', 'dsid') ?? ''),
    cookies: line.cookies,
    services,
    validatedAt: Date.now(),
  };
}
