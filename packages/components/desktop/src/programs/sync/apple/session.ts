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
  /** Kept only inside a secure OS keyring (`keep.secure === true`) for silent trusted re-auth. */
  readonly password?: string;
  /** Epoch ms of the last successful `/setup/ws/1/validate` or sign-in. */
  readonly validatedAt?: number;
  /** Epoch ms of the last password SRP sign-in (throttled so Apple does not spam sign-in alerts). */
  readonly lastSrpAt?: number;
}

const isTexts = (value: unknown): value is Readonly<Record<string, string>> =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every((one) => typeof one === 'string');

const TEXTS = ['address', 'name', 'person', 'client', 'token', 'trust', 'country'] as const;

function isSession(value: unknown): value is AppleSession {
  if (typeof value !== 'object' || value === null) return false;
  const cookies: unknown = Reflect.get(value, 'cookies');
  const password: unknown = Reflect.get(value, 'password');
  const validatedAt: unknown = Reflect.get(value, 'validatedAt');
  const lastSrpAt: unknown = Reflect.get(value, 'lastSrpAt');
  return (
    TEXTS.every((key) => typeof Reflect.get(value, key) === 'string') &&
    isTexts(cookies) &&
    'apple' in cookies &&
    'icloud' in cookies &&
    isTexts(Reflect.get(value, 'services')) &&
    (password === undefined || typeof password === 'string') &&
    (validatedAt === undefined || (typeof validatedAt === 'number' && Number.isFinite(validatedAt))) &&
    (lastSrpAt === undefined || (typeof lastSrpAt === 'number' && Number.isFinite(lastSrpAt)))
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
