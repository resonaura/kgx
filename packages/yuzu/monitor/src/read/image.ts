/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { closeSync, openSync, readSync } from 'node:fs';

const MACHINES: Readonly<Record<number, string>> = {
  3: 'i386',
  40: 'arm',
  62: 'x86_64',
  183: 'aarch64',
  243: 'riscv64',
  258: 'loongarch64',
};

/** The machine code in the head of a program file. */
export function machineIn(head: Uint8Array): string | null {
  if (head.length < 20 || String.fromCharCode(...head.subarray(1, 4)) !== 'ELF') return null;
  const [low = 0, high = 0] = head.subarray(18, 20);
  // The byte before tells which of the two comes first.
  return MACHINES[head[5] === 2 ? low * 256 + high : high * 256 + low] ?? null;
}

const known = new Map<string, string | null>();

/** The machine code of a program, which is read once. */
export function machineOf(path: string): string | null {
  const before = known.get(path);
  if (before !== undefined) return before;
  let machine: string | null = null;
  try {
    const file = openSync(path, 'r');
    try {
      const head = new Uint8Array(20);
      readSync(file, head, 0, 20, 0);
      machine = machineIn(head);
    } finally {
      closeSync(file);
    }
  } catch {
    // It is replaced by an update, or closed to this person.
  }
  known.set(path, machine);
  return machine;
}
