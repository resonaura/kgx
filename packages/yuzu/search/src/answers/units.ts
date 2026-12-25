/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Each kind of size with what one of a unit is in the first of its kind. */
const KINDS: readonly Readonly<Record<string, readonly [size: number, ...names: string[]]>>[] = [
  {
    m: [1, 'meter', 'meters', 'metre', 'metres', 'м'],
    km: [1000, 'kilometer', 'kilometers', 'kilometres', 'км'],
    cm: [0.01, 'centimeter', 'centimeters', 'centimetres', 'см'],
    mm: [0.001, 'millimeter', 'millimeters', 'millimetres', 'мм'],
    mi: [1609.344, 'mile', 'miles', 'миль'],
    yd: [0.9144, 'yard', 'yards'],
    ft: [0.3048, 'foot', 'feet', 'фут', 'футов'],
    in: [0.0254, 'inch', 'inches', '"', 'дюйм', 'дюймов'],
    nmi: [1852, 'nautical'],
  },
  {
    kg: [1, 'kilo', 'kilogram', 'kilograms', 'кг'],
    g: [0.001, 'gram', 'grams', 'г'],
    mg: [1e-6, 'milligram', 'milligrams', 'мг'],
    t: [1000, 'ton', 'tons', 'tonne', 'tonnes', 'т'],
    lb: [0.45359237, 'lbs', 'pound', 'pounds', 'фунт', 'фунтов'],
    oz: [0.028349523125, 'ounce', 'ounces', 'унция', 'унций'],
    st: [6.35029318, 'stone'],
  },
  {
    B: [1, 'byte', 'bytes', 'б'],
    kB: [1e3, 'kb', 'кб'],
    MB: [1e6, 'mb', 'мб'],
    GB: [1e9, 'gb', 'гб'],
    TB: [1e12, 'tb', 'тб'],
    KiB: [1024, 'kib'],
    MiB: [1024 ** 2, 'mib'],
    GiB: [1024 ** 3, 'gib'],
    TiB: [1024 ** 4, 'tib'],
    bit: [1 / 8, 'bits', 'бит'],
    Mbit: [1e6 / 8, 'mbit'],
    Gbit: [1e9 / 8, 'gbit'],
  },
  {
    l: [1, 'liter', 'liters', 'litre', 'litres', 'л'],
    ml: [0.001, 'milliliter', 'milliliters', 'мл'],
    gal: [3.785411784, 'gallon', 'gallons'],
    qt: [0.946352946, 'quart', 'quarts'],
    pt: [0.473176473, 'pint', 'pints'],
    cup: [0.2365882365, 'cups'],
    floz: [0.0295735295625, 'fl oz'],
    tbsp: [0.01478676478125, 'tablespoon', 'tablespoons'],
    tsp: [0.00492892159375, 'teaspoon', 'teaspoons'],
  },
  {
    s: [1, 'sec', 'second', 'seconds', 'сек'],
    ms: [0.001, 'millisecond', 'milliseconds', 'мс'],
    min: [60, 'minute', 'minutes', 'мин'],
    h: [3600, 'hr', 'hour', 'hours', 'ч', 'год'],
    d: [86_400, 'day', 'days', 'дней', 'днів'],
    wk: [604_800, 'week', 'weeks', 'недель', 'тижнів'],
  },
  {
    'km/h': [1 / 3.6, 'kmh', 'kph', 'км/ч', 'км/год'],
    'm/s': [1, 'mps', 'м/с'],
    mph: [0.44704, 'mi/h'],
    kn: [1852 / 3600, 'knot', 'knots'],
  },
  {
    'm²': [1, 'm2', 'sqm', 'м2'],
    'km²': [1e6, 'km2'],
    ha: [1e4, 'hectare', 'hectares', 'га'],
    ac: [4046.8564224, 'acre', 'acres'],
    'ft²': [0.09290304, 'ft2', 'sqft'],
  },
];

const HEAT: Readonly<Record<string, readonly [sign: string, ...names: string[]]>> = {
  c: ['°C', '°c', 'celsius', 'с'],
  f: ['°F', '°f', 'fahrenheit'],
  k: ['K', 'kelvin'],
};
const toCelsius = (value: number, from: string): number =>
  from === 'c' ? value : from === 'f' ? ((value - 32) * 5) / 9 : value - 273.15;
const fromCelsius = (value: number, to: string): number =>
  to === 'c' ? value : to === 'f' ? (value * 9) / 5 + 32 : value + 273.15;

const heatOf = (name: string): string | undefined =>
  Object.entries(HEAT).find(
    ([key, [, ...names]]) => key === name.toLowerCase() || names.includes(name.toLowerCase()),
  )?.[0];

function unitOf(name: string): { kind: number; unit: string; size: number } | null {
  // `Mb` and `MB` are not the same, so what was written comes before its small letters.
  for (const written of [name, name.toLowerCase()]) {
    for (const [kind, units] of KINDS.entries()) {
      for (const [unit, [size, ...names]] of Object.entries(units)) {
        if (unit === written || names.includes(written)) return { kind, unit, size };
      }
    }
  }
  return null;
}

export interface Conversion {
  readonly value: number;
  readonly unit: string;
  readonly from: string;
}

export const CONVERSION =
  /^(-?\d[\d ]*(?:[.,]\d+)?|-?[.,]\d+)\s*([\p{L}°"$€£¥₴₽][\p{L}\d°²/" ]*?)\s+(?:to|in|as|в|у|до)\s+([\p{L}°$€£¥₴₽][\p{L}\d°²/" ]*)$/iu;

export const readAmount = (text: string): number =>
  Number(text.replaceAll(' ', '').replace(',', '.'));

/** `192 cm to ft`, `25 c to f`, `4.5 gb to mb`. */
export function convert(text: string): Conversion | null {
  const found = CONVERSION.exec(text.trim());
  if (!found) return null;
  const [, amount = '', from = '', to = ''] = found;
  const value = readAmount(amount);
  const [warm, warmer] = [heatOf(from), heatOf(to)];
  if (warm && warmer) {
    return {
      value: fromCelsius(toCelsius(value, warm), warmer),
      unit: HEAT[warmer]?.[0] ?? '',
      from: `${amount.trim()} ${HEAT[warm]?.[0] ?? ''}`,
    };
  }
  const [one, other] = [unitOf(from), unitOf(to)];
  if (!one || !other || one.kind !== other.kind) return null;
  return {
    value: (value * one.size) / other.size,
    unit: other.unit,
    from: `${amount.trim()} ${one.unit}`,
  };
}
