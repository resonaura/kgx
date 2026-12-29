/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/** `public/fonts/manifest.json`, as `tooling/fonts` writes it. */
export interface FontManifest {
  readonly emojiFont?: string | null;
  readonly families?: readonly {
    readonly slug?: string;
    readonly pack?: string;
    readonly faces?: readonly { readonly weight?: number; readonly file?: string }[];
  }[];
}

/** The fonts of the interface itself. */
const INTERFACE: ReadonlySet<string> = new Set(['inter', 'jetbrains-mono']);

/** Characters of these scripts are drawn after the custom of the language, each by its own font. */
const HAN: Readonly<Record<string, string>> = {
  Hans: 'noto-sans-sc',
  Hant: 'noto-sans-tc',
  Jpan: 'noto-sans-jp',
  Kore: 'noto-sans-kr',
};

function hanFont(language: string): string | undefined {
  try {
    const { script } = new Intl.Locale(language).maximize();
    return script === undefined ? undefined : HAN[script];
  } catch {
    return undefined;
  }
}

/**
 * The files in the order they are brought. The first batch is there before the first frame: the
 * interface and, where the first language of the person needs one, its font of 6 to 11 MB. The
 * languages after it go before those the person did not choose, and regular faces before bold.
 */
export function fontBatches(
  manifest: FontManifest,
  languages: readonly string[],
): readonly (readonly string[])[] {
  const families = manifest.families ?? [];
  const chosen = languages.map(hanFont);
  const files = (of: typeof families, keep: (weight?: number) => boolean): string[] =>
    of
      .flatMap((family) => family.faces ?? [])
      .flatMap((face) => (face.file && keep(face.weight) ? [face.file] : []));
  const isInterface = (slug?: string): boolean => slug !== undefined && INTERFACE.has(slug);
  const rank = (slug?: string): number => {
    const at = chosen.indexOf(slug);
    return slug === undefined || at < 0 ? chosen.length : at;
  };

  const han = families
    .filter((family) => family.pack === 'cjk')
    .toSorted((a, b) => rank(a.slug) - rank(b.slug));
  const first = han.filter((family) => family.slug !== undefined && family.slug === chosen[0]);
  const later = han.filter((family) => !first.includes(family));
  const others = families.filter((family) => family.pack !== 'cjk' && !isInterface(family.slug));
  const regular = (weight?: number): boolean => weight === 400;
  const bold = (weight?: number): boolean => weight !== 400;

  return [
    [
      ...files(
        families.filter((family) => isInterface(family.slug)),
        () => true,
      ),
      ...files(first, regular),
    ],
    [
      ...files(first, bold),
      ...files(others, () => true),
      ...(manifest.emojiFont ? [manifest.emojiFont] : []),
    ],
    files(later, regular),
    files(later, bold),
  ];
}

/** The languages the person chose in the settings of the system, else those of the browser. */
export function preferredLanguages(saved: string | null): readonly string[] {
  const found = /"preferredLanguages":(\[[^\]]*\])/.exec(saved ?? '')?.[1];
  if (found !== undefined) {
    const list: unknown = JSON.parse(found);
    if (Array.isArray(list)) return list.filter((tag) => typeof tag === 'string');
  }
  return navigator.languages;
}
