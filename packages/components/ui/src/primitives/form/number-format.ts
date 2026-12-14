/* SPDX-License-Identifier: Apache-2.0. */
export function formatNumberValue(
  value: number,
  locale?: string,
  formatOptions?: Intl.NumberFormatOptions,
): string {
  if (!Number.isFinite(value)) return '';
  try {
    return new Intl.NumberFormat(locale, formatOptions).format(value);
  } catch {
    return String(value);
  }
}

export function parseLocaleNumber(raw: string, formatOptions?: Intl.NumberFormatOptions): number {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return Number.NaN;
  const cleaned = trimmed.replace(/[^0-9eE.+\-,]/g, '').replace(/,(?=\d{3}(?:\D|$))/g, '');
  const normalized = cleaned.includes('.')
    ? cleaned.replaceAll(',', '')
    : cleaned.replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return Number.NaN;
  if (formatOptions?.style === 'percent' && trimmed.includes('%')) return parsed / 100;
  return parsed;
}

export function clampNumberStep(value: number, min: number, max: number, step: number): number {
  const clamped = Math.min(max, Math.max(min, value));
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Number(clamped.toFixed(Math.min(10, Math.max(0, decimals))));
}
