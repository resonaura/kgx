/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { AppleCookies } from './line.js';

/** What stays of a sign-in. It opens the account, so it is kept only in the keyring. */
export interface AppleSession {
  readonly address: string;
  readonly name: string;
  /** The number of the account. */
  readonly person: string;
  readonly client: string;
  readonly token: string;
  readonly trust: string;
  readonly country: string;
  readonly cookies: AppleCookies;
  /** Where each of the services of this account is. */
  readonly services: Readonly<Record<string, string>>;
}

const isTexts = (value: unknown): value is Readonly<Record<string, string>> =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every((one) => typeof one === 'string');

const TEXTS = ['address', 'name', 'person', 'client', 'token', 'trust', 'country'] as const;

function isSession(value: unknown): value is AppleSession {
  if (typeof value !== 'object' || value === null) return false;
  const cookies: unknown = Reflect.get(value, 'cookies');
  return (
    TEXTS.every((key) => typeof Reflect.get(value, key) === 'string') &&
    isTexts(cookies) &&
    'apple' in cookies &&
    'icloud' in cookies &&
    isTexts(Reflect.get(value, 'services'))
  );
}

export function readAppleSession(text: string | null): AppleSession | undefined {
  if (text === null) return undefined;
  try {
    const value: unknown = JSON.parse(text);
    return isSession(value) ? value : undefined;
  } catch {
    // What cannot be read is no session, and a new sign-in puts another in its place.
    return undefined;
  }
}
