/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** English words of the system, in the American spelling, and what they are in the language. */
export type Words = Readonly<Record<string, string>>;
type Load = () => Promise<{ readonly words: Words }>;

/** Where a word is missing, the system speaks the next language of the person. */
const TRANSLATED: Readonly<Record<string, Load>> = {
  de: () => import('../packs/de/index.js'),
  es: () => import('../packs/es/index.js'),
  fr: () => import('../packs/fr/index.js'),
  it: () => import('../packs/it/index.js'),
  ja: () => import('../packs/ja/index.js'),
  ko: () => import('../packs/ko/index.js'),
  pl: () => import('../packs/pl/index.js'),
  pt: () => import('../packs/pt-br/index.js'),
  'pt-PT': () => import('../packs/pt-pt/index.js'),
  uk: () => import('../packs/uk/index.js'),
  zh: () => import('../packs/zh-hans/index.js'),
  'zh-Hant': () => import('../packs/zh-hant/index.js'),
};

/** A few words each, which no speaker has read yet. The settings say so. */
const DRAFTS: Readonly<Record<string, Load>> = {
  ay: () => import('../packs/ay.js'),
  chr: () => import('../packs/chr.js'),
  crk: () => import('../packs/crk.js'),
  gn: () => import('../packs/gn.js'),
  haw: () => import('../packs/haw.js'),
  iu: () => import('../packs/iu.js'),
  mi: () => import('../packs/mi.js'),
  nah: () => import('../packs/nah.js'),
  nv: () => import('../packs/nv.js'),
  oj: () => import('../packs/oj.js'),
  qu: () => import('../packs/qu.js'),
  yua: () => import('../packs/yua.js'),
};
const PACKS: Readonly<Record<string, Load>> = { ...TRANSLATED, ...DRAFTS };
export const PACK_TAGS = Object.keys(PACKS);

/** Regions that write Chinese in the traditional way when they do not say which. */
const TRADITIONAL = /^zh-(TW|HK|MO)$/;

/** The pack for a language: its own, or that of the language without its country. */
export function packOf(tag: string): string | null {
  if (TRADITIONAL.test(tag)) return 'zh-Hant';
  for (let at = tag; at !== ''; at = at.slice(0, Math.max(0, at.lastIndexOf('-'))))
    if (Object.hasOwn(PACKS, at)) return at;
  return null;
}
/** Packs that speak the whole system. New words may come before their translation; a test allows a few. */
export const WHOLE: ReadonlySet<string> = new Set([
  'de',
  'es',
  'fr',
  'it',
  'ja',
  'ko',
  'pl',
  'pt',
  'pt-PT',
  'uk',
  'zh',
  'zh-Hant',
]);
export const isDraft = (pack: string): boolean => Object.hasOwn(DRAFTS, pack);

const loaded = new Map<string, Words>();
const asked = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;

export const subscribeWords = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const wordsVersion = (): number => version;
export const wordsOf = (tag: string): Words | undefined => {
  const pack = packOf(tag);
  return pack === null ? undefined : loaded.get(pack);
};

/** Brings the words of these languages. What cannot be brought is asked for again next time. */
export async function loadWords(tags: readonly string[]): Promise<void> {
  const packs = [...new Set(tags.flatMap((tag) => packOf(tag) ?? []))];
  await Promise.all(
    packs.map((pack) => {
      const load = PACKS[pack];
      if (!load) return undefined;
      const coming = asked.get(pack) ?? bring(pack, load);
      asked.set(pack, coming);
      return coming;
    }),
  );
}

async function bring(pack: string, load: Load): Promise<void> {
  try {
    loaded.set(pack, (await load()).words);
    version += 1;
    for (const listener of listeners) listener();
  } catch (error) {
    asked.delete(pack);
    console.error(`The words of ${pack} did not come.`, error);
  }
}
