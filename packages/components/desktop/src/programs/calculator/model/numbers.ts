/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export interface NumberStyle {
  /** The most figures after the point. The number itself stays whole. */
  readonly places: number;
  readonly commas: boolean;
}

export const PLACES = 15;

const grouped = (whole: string): string => whole.replace(/\B(?=(\d{3})+$)/g, ',');

/** A number while it is typed: every figure stays, also a point or a zero at the end. */
export function showTyped(text: string, { commas }: Pick<NumberStyle, 'commas'>): string {
  const [, sign = '', whole = '', rest = ''] = /^(-?)(\d*)(.*)$/s.exec(text) ?? [];
  return `${sign ? '−' : ''}${commas ? grouped(whole) : whole}${rest.replace('-', '−')}`;
}

/** A result: rounded to what a double knows for sure, with no zeros at its end. */
export function showNumber(value: number, { places, commas }: NumberStyle): string {
  if (!Number.isFinite(value)) return 'Undefined';
  const sure = Number(value.toPrecision(14));
  if (sure === 0) return '0';
  const size = Math.abs(sure);
  if (size >= 1e16 || size < 1e-9) {
    const [figures = '', power = ''] = sure.toExponential(Math.min(places, 10)).split('e');
    const short = figures.includes('.') ? figures.replace(/\.?0+$/, '') : figures;
    return `${short}e${power.replace('+', '')}`.replaceAll('-', '−');
  }
  const fixed = sure.toFixed(Math.min(places, PLACES));
  const short = fixed.includes('.') ? fixed.replace(/\.?0+$/, '') : fixed;
  return showTyped(short === '-0' ? '0' : short, { commas });
}

/** A number out of the clipboard, with either sign of minus and with groups; null for other text. */
export function readNumber(text: string): number | null {
  const plain = text.trim().replaceAll('−', '-').replace(/[\s_]/g, '');
  const bare =
    /,\d{3}(?!\d)/.test(plain) || plain.includes('.') ? plain.replaceAll(',', '') : plain;
  const value = Number(bare.replace(',', '.'));
  return bare === '' || !Number.isFinite(value) ? null : value;
}
