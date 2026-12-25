/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** Units of one kind, each with what one of them is in the first. */
const SIZES = {
  Angle: {
    Degrees: ['°', 1],
    Radians: ['rad', 180 / Math.PI],
    Gradians: ['gon', 0.9],
    Turns: ['tr', 360],
    'Arc Minutes': ['′', 1 / 60],
    'Arc Seconds': ['″', 1 / 3600],
  },
  Area: {
    'Square Metres': ['m²', 1],
    'Square Kilometres': ['km²', 1e6],
    'Square Centimetres': ['cm²', 1e-4],
    Hectares: ['ha', 1e4],
    Acres: ['ac', 4046.8564224],
    'Square Feet': ['ft²', 0.09290304],
    'Square Inches': ['in²', 0.00064516],
    'Square Yards': ['yd²', 0.83612736],
    'Square Miles': ['mi²', 2589988.110336],
  },
  Data: {
    Bytes: ['B', 1],
    Bits: ['bit', 1 / 8],
    Kilobytes: ['kB', 1e3],
    Megabytes: ['MB', 1e6],
    Gigabytes: ['GB', 1e9],
    Terabytes: ['TB', 1e12],
    Kibibytes: ['KiB', 1024],
    Mebibytes: ['MiB', 1024 ** 2],
    Gibibytes: ['GiB', 1024 ** 3],
    Tebibytes: ['TiB', 1024 ** 4],
  },
  Energy: {
    Joules: ['J', 1],
    Kilojoules: ['kJ', 1e3],
    Calories: ['cal', 4.184],
    Kilocalories: ['kcal', 4184],
    'Kilowatt Hours': ['kWh', 3.6e6],
    'British Thermal Units': ['BTU', 1055.05585262],
    Electronvolts: ['eV', 1.602176634e-19],
  },
  Force: {
    Newtons: ['N', 1],
    Kilonewtons: ['kN', 1e3],
    'Kilograms Force': ['kgf', 9.80665],
    'Pounds Force': ['lbf', 4.4482216152605],
  },
  Length: {
    Metres: ['m', 1],
    Kilometres: ['km', 1e3],
    Centimetres: ['cm', 0.01],
    Millimetres: ['mm', 0.001],
    Micrometres: ['µm', 1e-6],
    Nanometres: ['nm', 1e-9],
    Inches: ['in', 0.0254],
    Feet: ['ft', 0.3048],
    Yards: ['yd', 0.9144],
    Miles: ['mi', 1609.344],
    'Nautical Miles': ['nmi', 1852],
    'Astronomical Units': ['au', 149597870700],
    'Light Years': ['ly', 9460730472580800],
  },
  Power: {
    Watts: ['W', 1],
    Kilowatts: ['kW', 1e3],
    Megawatts: ['MW', 1e6],
    'Metric Horsepower': ['PS', 735.49875],
    Horsepower: ['hp', 745.6998715822702],
  },
  Pressure: {
    Pascals: ['Pa', 1],
    Hectopascals: ['hPa', 100],
    Kilopascals: ['kPa', 1e3],
    Bars: ['bar', 1e5],
    Atmospheres: ['atm', 101325],
    'Millimetres of Mercury': ['mmHg', 133.322387415],
    'Pounds per Square Inch': ['psi', 6894.757293168],
  },
  Speed: {
    'Metres per Second': ['m/s', 1],
    'Kilometres per Hour': ['km/h', 1 / 3.6],
    'Miles per Hour': ['mph', 0.44704],
    Knots: ['kn', 1852 / 3600],
    'Feet per Second': ['ft/s', 0.3048],
    'Speed of Light': ['c', 299792458],
  },
  Temperature: { Celsius: ['°C', 1], Fahrenheit: ['°F', 5 / 9], Kelvin: ['K', 1] },
  Time: {
    Seconds: ['s', 1],
    Milliseconds: ['ms', 0.001],
    Microseconds: ['µs', 1e-6],
    Minutes: ['min', 60],
    Hours: ['h', 3600],
    Days: ['d', 86400],
    Weeks: ['wk', 604800],
    Years: ['yr', 31557600],
  },
  Volume: {
    Litres: ['l', 1],
    Millilitres: ['ml', 0.001],
    'Cubic Metres': ['m³', 1000],
    'Cubic Centimetres': ['cm³', 0.001],
    'Teaspoons (US)': ['tsp', 0.00492892159375],
    'Tablespoons (US)': ['tbsp', 0.01478676478125],
    'Fluid Ounces (US)': ['fl oz', 0.0295735295625],
    'Cups (US)': ['cup', 0.2365882365],
    'Pints (US)': ['pt', 0.473176473],
    'Quarts (US)': ['qt', 0.946352946],
    'Gallons (US)': ['gal', 3.785411784],
    'Gallons (UK)': ['gal UK', 4.54609],
  },
  Weight: {
    Kilograms: ['kg', 1],
    Grams: ['g', 0.001],
    Milligrams: ['mg', 1e-6],
    'Metric Tons': ['t', 1000],
    Pounds: ['lb', 0.45359237],
    Ounces: ['oz', 0.028349523125],
    Stones: ['st', 6.35029318],
    Carats: ['ct', 0.0002],
  },
} as const satisfies Record<string, Record<string, readonly [sign: string, size: number]>>;

/** What one of a currency is not, but how many of it one dollar is. */
export interface CalculatorRates {
  readonly at: number;
  readonly of: Readonly<Record<string, number>>;
}

export const CURRENCY = 'Currency';
/** Shown first; the others follow by their code. */
const COMMON = ['USD', 'EUR', 'GBP', 'UAH', 'PLN', 'CZK', 'CHF', 'JPY', 'CNY', 'CAD', 'AUD'];

export interface Unit {
  readonly id: string;
  readonly name: string;
  readonly sign: string;
}

const TABLE = new Map<string, readonly (Unit & { readonly size: number })[]>(
  Object.entries(SIZES).map(([kind, units]) => [
    kind,
    Object.entries(units).map(([name, [sign, size]]) => ({ id: name, name, sign, size })),
  ]),
);

export const KINDS: readonly string[] = [...TABLE.keys(), CURRENCY].sort();

let names: Intl.DisplayNames | undefined;
const currency = (code: string): string => {
  names ??= new Intl.DisplayNames(['en'], { type: 'currency' });
  return names.of(code) ?? code;
};

export function unitsOf(kind: string, rates: CalculatorRates | null): readonly Unit[] {
  if (kind !== CURRENCY) return TABLE.get(kind) ?? [];
  const codes = Object.keys(rates?.of ?? {}).sort();
  const first = COMMON.filter((code) => codes.includes(code));
  return [...first, ...codes.filter((code) => !first.includes(code))].map((code) => ({
    id: code,
    name: currency(code),
    sign: code,
  }));
}

export interface Exchange {
  readonly kind: string;
  readonly from: string;
  readonly to: string;
}

/** The first pair of a kind. */
export function pairOf(kind: string): Exchange {
  if (kind === CURRENCY) return { kind, from: 'USD', to: 'EUR' };
  const [from, to] = TABLE.get(kind) ?? [];
  return { kind, from: from?.id ?? '', to: to?.id ?? '' };
}

const ZERO: Readonly<Record<string, number>> = { Celsius: 0, Fahrenheit: 32, Kelvin: 273.15 };

/** Null while the rates are not known. */
export function convertUnits(
  value: number,
  { kind, from, to }: Exchange,
  rates: CalculatorRates | null,
): number | null {
  if (kind === CURRENCY) {
    const [one, other] = [rates?.of[from], rates?.of[to]];
    return one && other ? (value / one) * other : null;
  }
  const units = TABLE.get(kind);
  const [one, other] = [from, to].map((id) => units?.find((unit) => unit.id === id)?.size);
  if (one === undefined || other === undefined) return null;
  return ((value - (ZERO[from] ?? 0)) * one) / other + (ZERO[to] ?? 0);
}
