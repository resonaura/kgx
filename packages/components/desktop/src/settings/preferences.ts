/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export const MODULES = [
  'wifi',
  'bluetooth',
  'sound',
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
  sources: ['us', 'ua'],
};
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
  vpn: false,
  checkUpdates: true,
  loginItems: true,
  sharing: false,
  night: false,
  natural: true,
  click: false,
  dockPosition: 'bottom',
  effect: 'scale',
  sidebar: 'medium',
  scroll: 'auto',
  highlight: 'accent',
  alert: 'chime',
  microphone: 'default',
  resolution: 'normal',
  textSize: 13,
  tracking: 5,
};
export function readOptions(value: unknown, base: typeof OPTIONS) {
  const result = { ...base };
  for (const [k, v] of Object.entries(fields(value))) {
    if (!Object.hasOwn(OPTIONS, k)) continue;
    const fallback = Object.getOwnPropertyDescriptor(OPTIONS, k)?.value;
    if (
      typeof v === typeof fallback &&
      (typeof v === 'boolean' ||
        (typeof v === 'string' && /^[a-zA-Z0-9-]{1,32}$/.test(v)) ||
        (typeof v === 'number' && v >= 0 && v <= 24))
    )
      Object.assign(result, { [k]: v });
  }
  return result;
}
