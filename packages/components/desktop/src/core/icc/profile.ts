/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Triple } from '../color/matrix.js';
import { D50 } from '../color/spaces.js';
import { readHeader, readTags, type IccHeader, type IccTag } from './read.js';
import { readTag, type TagValue } from './tags.js';

/** A colour profile (ICC.1). It is read as far as somebody asks. */
export class Profile {
  readonly header: IccHeader;
  readonly tags: readonly IccTag[];
  private readonly read = new Map<string, TagValue | undefined>();

  constructor(readonly bytes: Uint8Array) {
    this.header = readHeader(bytes);
    if (this.header.magic !== 'acsp') throw new Error('The profile is invalid.');
    this.tags = readTags(bytes);
  }

  /** What a tag says; nothing where it is not there or cannot be read. */
  tag(name: string): TagValue | undefined {
    if (this.read.has(name)) return this.read.get(name);
    const found = this.tags.find((one) => one.name === name);
    let value: TagValue | undefined;
    try {
      value = found && readTag(this.bytes, found);
    } catch {
      // First Aid tells what is wrong with it.
      value = undefined;
    }
    this.read.set(name, value);
    return value;
  }

  /** In one of these languages, or in the first that there is. */
  text(name: string, languages: readonly string[] = []): string | undefined {
    const value = this.tag(name);
    if (value?.kind !== 'text') return undefined;
    const short = (language: string): string => language.slice(0, 2).toLowerCase();
    const found =
      languages
        .map((one) => value.texts.find(({ language }) => short(language) === short(one)))
        .find((one) => one !== undefined) ??
      value.texts.find(({ language }) => short(language) === 'en') ??
      value.texts[0];
    return found?.text.trim() || undefined;
  }

  get white(): Triple {
    const value = this.tag('wtpt');
    const [white] = value?.kind === 'xyz' ? value.values : [];
    return white && white[1] > 0 ? white : D50;
  }
}
