/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { SearchHost } from '../host.js';
import type { Found, SearchProvider } from '../provider.js';

interface Site {
  readonly name: string;
  readonly url: string;
}
const WEB: Site = { name: 'the Web', url: 'https://duckduckgo.com/?q=' };
/** The first word that sends the rest to a site. */
const SITES: Readonly<Record<string, Site>> = {
  g: { name: 'Google', url: 'https://www.google.com/search?q=' },
  d: { name: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
  gh: { name: 'GitHub', url: 'https://github.com/search?q=' },
  yt: { name: 'YouTube', url: 'https://www.youtube.com/results?search_query=' },
  w: { name: 'Wikipedia', url: 'https://en.wikipedia.org/w/index.php?search=' },
};
const PREFIX = /^(\p{L}{1,2})\s+(\S.*)$/su;
/** A name with a known ending: `notes.txt` is a file and not a site. */
const HOST =
  /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:com|org|net|dev|io|app|me|ai|co|uk|de|fr|ua|eu|pl|jp|info|edu|gov)(?::\d{1,5})?(?:[/?#]\S*)?$/i;

/** The address that a text is; null for other text and for anything but the web. */
export function addressIn(text: string): string | null {
  const whole = HOST.test(text) ? `https://${text}` : text;
  if (!/^https?:\/\/\S+$/i.test(whole)) return null;
  return URL.canParse(whole) ? new URL(whole).href : null;
}

/** Addresses, sites by their prefix, and the web for all that is not found here. */
export const web = ({ openLink, copy }: SearchHost): SearchProvider => ({
  id: 'web',
  group: 'Web',
  priority: 0,
  search: (query) => {
    const link = (key: string, score: number, title: string, url: string): Found => ({
      key,
      score,
      title,
      detail: new URL(url).host,
      icon: { name: 'globe' },
      actions: [
        { id: 'open', label: 'Open in Browser', run: () => openLink(url) },
        { id: 'copy', label: 'Copy Link', run: () => copy(url) },
      ],
    });
    const address = addressIn(query);
    if (address !== null) return [link('address', 1, query, address)];
    const [, prefix = '', words = ''] = PREFIX.exec(query) ?? [];
    const site = Object.hasOwn(SITES, prefix.toLowerCase())
      ? SITES[prefix.toLowerCase()]
      : undefined;
    const of = ({ name, url }: Site, text: string, score: number): Found =>
      link(`in:${name}`, score, `Search ${name} for “${text}”`, url + encodeURIComponent(text));
    return [...(site ? [of(site, words, 0.98)] : []), of(WEB, query, 0.06)];
  },
});
