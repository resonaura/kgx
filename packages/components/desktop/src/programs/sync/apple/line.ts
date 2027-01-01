/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  buildProxiedHeaders,
  extractResponseCookies,
  mergeCookieHeaders,
  resolveProxiedUrl,
} from '../proxy.js';

/** What went wrong, as it is told to a person. */
export type AppleProblem =
  'password' | 'code' | 'locked' | 'key' | 'terms' | 'expired' | 'busy' | 'network' | 'server';

export class AppleError extends Error {
  constructor(
    readonly problem: AppleProblem,
    /** What was asked and what the answer was, without anything secret. */
    readonly detail: string,
  ) {
    super(`Apple (${problem}): ${detail}`);
    this.name = 'AppleError';
  }
}

/** Cookies are kept apart by whose they are: those of the sign-in are not for the other services. */
export type AppleCookies = Readonly<Record<'apple' | 'icloud', string>>;
export const NO_COOKIES: AppleCookies = { apple: '', icloud: '' };

export interface AppleWire {
  readonly fetchFn?: typeof fetch;
  /** Only a page in a browser needs one. */
  readonly proxyUrl?: string;
  /** Minimum interval between automatic silent SRP sign-ins (defaults to 12 hours). */
  readonly srpCooldownMs?: number;
}

const sideOf = (host: string): keyof AppleCookies | undefined => {
  if (/(^|\.)apple\.com$/.test(host)) return 'apple';
  return /(^|\.)icloud\.com(\.cn)?$/.test(host) ? 'icloud' : undefined;
};

/** The way to the servers of Apple. It carries the cookies, and to no other host than theirs. */
export class AppleLine {
  constructor(
    private readonly wire: AppleWire = {},
    public cookies: AppleCookies = NO_COOKIES,
  ) {}

  /** The address by which a picture or a file is loaded without this line. */
  reach(url: string): string {
    return resolveProxiedUrl(url, this.wire.proxyUrl);
  }

  async ask(
    url: string,
    init: {
      readonly method?: string;
      readonly headers?: Readonly<Record<string, string>>;
      readonly body?: unknown;
    } = {},
  ): Promise<Response> {
    const { host, pathname } = new URL(url);
    const side = sideOf(host);
    const cookies = side === undefined ? '' : this.cookies[side];
    const fetchFn = this.wire.fetchFn ?? globalThis.fetch.bind(globalThis);
    let answer: Response;
    try {
      answer = await fetchFn(this.reach(url), {
        method: init.method ?? 'GET',
        headers: buildProxiedHeaders(
          { ...init.headers, ...(cookies ? { Cookie: cookies } : {}) },
          this.wire.proxyUrl,
        ),
        ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      });
    } catch (error) {
      throw new AppleError('network', `${host}${pathname}: ${String(error)}`);
    }
    const given = side === undefined ? undefined : extractResponseCookies(answer.headers);
    if (side !== undefined && given !== undefined)
      this.cookies = { ...this.cookies, [side]: mergeCookieHeaders(cookies, given) ?? '' };
    return answer;
  }
}
