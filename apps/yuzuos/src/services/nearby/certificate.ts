/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { createHash, X509Certificate } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const YEARS_DAYS = 3650;

export interface Certificate {
  readonly key: string;
  readonly cert: string;
  /** What others know this computer by: SHA-256 of the certificate, in large hexadecimal digits. */
  readonly fingerprint: string;
}

const fingerprintOf = (cert: string): string =>
  createHash('sha256').update(new X509Certificate(cert).raw).digest('hex').toUpperCase();

/**
 * The certificate that this computer shows to others. It is made once and says nothing of the
 * person. The key stays in a file that only they can read.
 */
export async function openCertificate(folder: string): Promise<Certificate> {
  const file = join(folder, 'certificate.pem');
  const parse = (text: string): Certificate => {
    const key = /-----BEGIN PRIVATE KEY-----[^]+?-----END PRIVATE KEY-----/.exec(text)?.[0];
    const cert = /-----BEGIN CERTIFICATE-----[^]+?-----END CERTIFICATE-----/.exec(text)?.[0];
    if (key === undefined || cert === undefined) throw new Error('The certificate is broken');
    if (Date.parse(new X509Certificate(cert).validTo) < Date.now()) throw new Error('It is old');
    return { key: `${key}\n`, cert: `${cert}\n`, fingerprint: fingerprintOf(cert) };
  };
  const old = await readFile(file, 'utf8').then(parse, () => null);
  if (old) return old;
  await mkdir(folder, { recursive: true, mode: 0o700 });
  const { stdout } = await exec('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-sha256',
    '-batch',
    '-days',
    String(YEARS_DAYS),
    '-subj',
    '/CN=nearby',
    '-keyout',
    '-',
    '-out',
    '-',
  ]);
  const made = parse(stdout);
  await writeFile(`${file}.new`, made.key + made.cert, { mode: 0o600 });
  await rename(`${file}.new`, file);
  return made;
}
