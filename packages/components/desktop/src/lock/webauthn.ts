/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { BiometricAdapter, Verdict } from './ports.js';

export const encode = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
export const decode = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const challenge = () => crypto.getRandomValues(new Uint8Array(32));
export interface Passkey {
  id: string;
  key: string;
  name: string;
}

export async function platformAvailable() {
  return (
    typeof PublicKeyCredential !== 'undefined' &&
    PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
  );
}
export async function enroll(
  name: string,
  existing: readonly Passkey[],
  signal: AbortSignal,
): Promise<Passkey> {
  const created = await navigator.credentials.create({
    signal,
    publicKey: {
      challenge: challenge(),
      rp: { name: 'YuzuOS Demo' },
      user: { id: challenge(), name, displayName: name },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required' },
      excludeCredentials: existing.map((k) => ({ type: 'public-key', id: decode(k.id) })),
      timeout: 60000,
      attestation: 'none',
    },
  });
  if (
    !(created instanceof PublicKeyCredential) ||
    !(created.response instanceof AuthenticatorAttestationResponse)
  )
    throw new Error('Enrollment cancelled');
  const key = created.response.getPublicKey();
  if (!key || created.response.getPublicKeyAlgorithm() !== -7)
    throw new Error('Unsupported authenticator');
  return { id: encode(created.rawId), key: encode(key), name };
}

// WebAuthn uses ASN.1 DER for ES256, Web Crypto takes two unsigned 32-byte integers.
function signature(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] !== 48 || bytes[1] !== bytes.length - 2) throw new Error('Invalid signature');
  let pos = 2;
  const raw = new Uint8Array(64);
  for (const at of [0, 32]) {
    if (bytes[pos++] !== 2) throw new Error('Invalid integer');
    let length = bytes[pos++];
    if (!length || length > 33 || bytes[pos] >= 128 || pos + length > bytes.length)
      throw new Error('Invalid integer');
    if (length === 33) {
      if (bytes[pos++] !== 0) throw new Error('Invalid integer');
      length--;
    }
    raw.set(bytes.subarray(pos, pos + length), at + 32 - length);
    pos += length;
  }
  if (pos !== bytes.length) throw new Error('Invalid signature length');
  return raw;
}
export class PlatformCredentials implements BiometricAdapter {
  readonly factor = 'fingerprint';
  // Browsers own the modal prompt. Request it from a gesture to leave password entry available.
  readonly automatic = false;
  constructor(private readonly keys: readonly Passkey[]) {}
  async scan(signal: AbortSignal): Promise<Verdict> {
    const nonce = challenge();
    const result = await navigator.credentials.get({
      signal,
      publicKey: {
        challenge: nonce,
        userVerification: 'required',
        timeout: 30000,
        allowCredentials: this.keys.map((k) => ({
          type: 'public-key',
          id: decode(k.id),
          transports: ['internal'],
        })),
      },
    });
    if (
      !(result instanceof PublicKeyCredential) ||
      !(result.response instanceof AuthenticatorAssertionResponse)
    )
      return { ok: false };
    const enrolled = this.keys.find((k) => k.id === encode(result.rawId));
    const { clientDataJSON, authenticatorData, signature: sig } = result.response;
    const client = JSON.parse(new TextDecoder().decode(clientDataJSON));
    const data = new Uint8Array(authenticatorData);
    const rp = new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(location.hostname)),
    );
    if (
      !enrolled ||
      client.type !== 'webauthn.get' ||
      client.origin !== location.origin ||
      client.crossOrigin ||
      client.challenge !==
        encode(nonce.buffer).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') ||
      data.length < 37 ||
      (data[32] & 5) !== 5 ||
      !rp.every((b, i) => b === data[i])
    )
      return { ok: false };
    const key = await crypto.subtle.importKey(
      'spki',
      decode(enrolled.key),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const payload = new Uint8Array(data.length + 32);
    payload.set(data);
    payload.set(new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON)), data.length);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      signature(sig),
      payload,
    );
    return valid ? { ok: true } : { ok: false };
  }
}
