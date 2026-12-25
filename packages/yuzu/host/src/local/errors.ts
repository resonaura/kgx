/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { FsError, type FsErrorCode } from '../port/fs.js';

const CODES: Readonly<Record<string, readonly [FsErrorCode, string]>> = {
  ENOENT: ['missing', 'Nothing is there.'],
  EEXIST: ['exists', 'This name is taken.'],
  ENOTEMPTY: ['exists', 'This name is taken.'],
  ENOTDIR: ['not-a-folder', 'This is a file.'],
  EISDIR: ['not-a-file', 'This is a folder.'],
  EACCES: ['protected', 'You may not change this place.'],
  EPERM: ['protected', 'You may not change this place.'],
  EROFS: ['protected', 'This disk can only be read.'],
  EBUSY: ['protected', 'The system uses this.'],
  ENOSPC: ['full', 'The disk is full.'],
  EDQUOT: ['full', 'Your part of the disk is full.'],
  ENAMETOOLONG: ['invalid', 'This name is too long.'],
  EINVAL: ['invalid', 'This name cannot be used here.'],
  ELOOP: ['invalid', 'The links here lead in a circle.'],
};

export const codeOf = (error: unknown): string | undefined =>
  error instanceof Error && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;

/** Says in the words of the port what the system says in codes. */
export async function told<Value>(path: string, work: () => Promise<Value>): Promise<Value> {
  try {
    return await work();
  } catch (cause) {
    if (cause instanceof FsError) throw cause;
    const [code, message] = CODES[codeOf(cause) ?? ''] ?? ['failed', 'The disk gave an error.'];
    throw new FsError(code, path, message, { cause });
  }
}

/** `undefined` for what is not there. */
export async function unlessMissing<Value>(work: Promise<Value>): Promise<Value | undefined> {
  try {
    return await work;
  } catch (error) {
    const code = codeOf(error);
    if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
    throw error;
  }
}
