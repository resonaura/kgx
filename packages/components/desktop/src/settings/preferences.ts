/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const MODULES = [
  'wifi',
  'bluetooth',
  'sound',
  'mirroring',
  'focus',
  'input',
  'battery',
  'playing',
  'search',
] as const;
export const LAYOUTS = { us: 'A', ru: 'RU', ua: 'UA', de: 'DE', jp: 'JP' };
export type Layout = keyof typeof LAYOUTS;
export const layouts = Object.keys(LAYOUTS).filter((id): id is Layout =>
  Object.hasOwn(LAYOUTS, id),
);
export const VISIBILITY = ['always', 'active', 'never'] as const;
export const HIDING = ['fullscreen', 'always', 'desktop', 'never'] as const;
export const DATE_MODES = ['space', 'always', 'never'] as const;
export interface MenuPreferences {
  modules: Record<(typeof MODULES)[number], (typeof VISIBILITY)[number]>;
  hide: (typeof HIDING)[number];
  date: (typeof DATE_MODES)[number];
  weekday: boolean;
  analog: boolean;
  period: boolean;
  flash: boolean;
  seconds: boolean;
  percent: boolean;
  controlPercent: boolean;
  sources: readonly Layout[];
}
export const MENU: MenuPreferences = {
  modules: {
    wifi: 'always',
    bluetooth: 'never',
    sound: 'always',
    mirroring: 'active',
    focus: 'active',
    input: 'active',
    battery: 'always',
    playing: 'active',
    search: 'always',
  },
  hide: 'fullscreen',
  date: 'space',
  weekday: true,
  analog: false,
  period: true,
  flash: false,
  seconds: false,
  percent: false,
  controlPercent: false,
  sources: ['us'],
};

const SOLID_BAR_LAYOUTS: ReadonlySet<string> = new Set([
  'ru',
  'ua',
  'uk',
  'jp',
  'ja',
  'ko',
  'zh',
  'ar',
  'he',
  'el',
  'hy',
  'ka',
  'th',
  'hi',
]);

/**
 * Matches macOS menu bar input indicator styling: Latin scripts render as an outline badge,
 * while non-Latin scripts render with a solid fill (in the dropdown menu all items are solid).
 */
export function isSolidInputBadge(source: {
  readonly id: string;
  readonly short: string;
}): boolean {
  return (
    SOLID_BAR_LAYOUTS.has(source.id.toLowerCase()) ||
    [...source.short].some((ch) => (ch.codePointAt(0) ?? 0) > 0x7f)
  );
}

const LOCALE_TO_LAYOUT: Readonly<Record<string, Layout>> = {
  en: 'us',
  ru: 'ru',
  uk: 'ua',
  ua: 'ua',
  de: 'de',
  ja: 'jp',
  jp: 'jp',
};

/**
 * Derives default input sources from browser/user languages for interactive demos.
 * Always starts with English (`us`) and appends supported secondary layouts; defaults to `['us']`.
 */
export function detectUserInputSources(browserLanguages?: readonly string[]): readonly Layout[] {
  const raw =
    browserLanguages ??
    (typeof navigator !== 'undefined'
      ? navigator.languages && navigator.languages.length > 0
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);
  const found: Layout[] = ['us'];
  for (const tag of raw) {
    const primary = tag.trim().toLowerCase().split(/[-_]/)[0] ?? '';
    const layout = LOCALE_TO_LAYOUT[primary];
    if (layout && !found.includes(layout)) found.push(layout);
  }
  return found;
}
const fields = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value))
    : {};
export function readMenu(value: unknown, base: MenuPreferences, legacy: unknown) {
  const v = fields(value),
    m = fields(v.modules);
  const result = { ...base, modules: { ...base.modules } };
  if (!value && fields(legacy).percent === true) result.percent = true;
  for (const k of MODULES)
    result.modules[k] = VISIBILITY.find((a) => a === m[k]) ?? base.modules[k];
  for (const k of [
    'weekday',
    'analog',
    'period',
    'flash',
    'seconds',
    'percent',
    'controlPercent',
  ] as const)
    if (typeof v[k] === 'boolean') result[k] = v[k] === true;
  result.hide = HIDING.find((a) => a === v.hide) ?? base.hide;
  result.date = DATE_MODES.find((a) => a === v.date) ?? base.date;
  if (Array.isArray(v.sources)) {
    const sources = [
      ...new Set(
        v.sources.slice(0, 10).filter((id): id is Layout => layouts.some((l) => l === id)),
      ),
    ];
    if (sources.length) result.sources = sources;
  }
  return JSON.stringify(result) === JSON.stringify(base) ? base : result;
}
export const OPTIONS = {
  sidebar: 'medium',
  highlight: 'accent',
};
export function readOptions(value: unknown, base: typeof OPTIONS) {
  const result = { ...base };
  for (const [k, v] of Object.entries(fields(value))) {
    if (!Object.hasOwn(OPTIONS, k)) continue;
    const fallback = Object.getOwnPropertyDescriptor(OPTIONS, k)?.value;
    if (typeof v === typeof fallback && typeof v === 'string' && /^[a-zA-Z0-9-]{1,32}$/.test(v))
      Object.assign(result, { [k]: v });
  }
  return result;
}
