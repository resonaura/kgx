/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Keeps only characters matching `pattern`, up to `maxLength`. */
export function sanitizeOtp(raw: string, maxLength: number, pattern?: string | RegExp): string {
  const regex =
    typeof pattern === 'string' ? new RegExp(pattern) : pattern instanceof RegExp ? pattern : null;
  let out = '';
  for (const ch of raw) {
    if (out.length >= maxLength) break;
    if (!regex || regex.test(ch)) out += ch;
  }
  return out;
}

/** Extracts a single character inserted at any position in `nextRaw` relative to `prev`. */
function findInsertedChar(prev: string, nextRaw: string): { ch: string; at: number } | null {
  if (nextRaw.length !== prev.length + 1) return null;
  let at = 0;
  while (at < prev.length && prev[at] === nextRaw[at]) at += 1;
  if (nextRaw.slice(at + 1) !== prev.slice(at)) return null;
  return { ch: nextRaw[at] ?? '', at };
}

/**
 * Resolves the next OTP value from a raw input change so sequential typing always appends cleanly,
 * Backspace removes from the right end, and formatted or overwrite pastes work regardless of where
 * the underlying TextInput caret landed.
 */
export function resolveOtpNext(
  prev: string,
  nextRaw: string,
  maxLength: number,
  pattern?: string | RegExp,
  pasteTransformer?: (pasted: string) => string,
): string {
  const inserted = findInsertedChar(prev, nextRaw);
  if (inserted) {
    const valid = sanitizeOtp(inserted.ch, 1, pattern);
    if (!valid || prev.length >= maxLength) return prev;
    return prev + valid;
  }
  if (nextRaw.length === prev.length - 1 && prev.length > 0) {
    return prev.slice(0, -1);
  }
  const transform = (raw: string): string => (pasteTransformer ? pasteTransformer(raw) : raw);
  if (prev.length > 0 && nextRaw.length > prev.length + 1) {
    if (nextRaw.startsWith(prev)) {
      const added = sanitizeOtp(transform(nextRaw.slice(prev.length)), maxLength, pattern);
      if (added.length >= maxLength) return added;
      return sanitizeOtp(prev + added, maxLength, pattern);
    }
    if (nextRaw.endsWith(prev)) {
      const added = sanitizeOtp(
        transform(nextRaw.slice(0, nextRaw.length - prev.length)),
        maxLength,
        pattern,
      );
      if (added.length >= maxLength) return added;
      return sanitizeOtp(prev + added, maxLength, pattern);
    }
  }
  return sanitizeOtp(transform(nextRaw), maxLength, pattern);
}
