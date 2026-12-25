/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { access, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { dataFolders, orNothing, type Env } from '@kgx/yuzu-registry/node';

interface IconFolder {
  readonly name: string;
  readonly size: number;
  readonly scalable: boolean;
}
interface Theme {
  readonly folders: readonly IconFolder[];
  readonly parents: readonly string[];
}

/** The groups of an `index.theme`. */
function groupsOf(text: string): ReadonlyMap<string, ReadonlyMap<string, string>> {
  const groups = new Map<string, Map<string, string>>();
  let group: Map<string, string> | undefined;
  for (const line of text.split(/\r?\n/)) {
    const title = /^\[(.+)\]\s*$/.exec(line)?.[1];
    if (title !== undefined) {
      group = new Map();
      groups.set(title, group);
      continue;
    }
    const at = line.indexOf('=');
    if (at > 0 && !line.startsWith('#'))
      group?.set(line.slice(0, at).trim(), line.slice(at + 1).trim());
  }
  return groups;
}

const listOf = (text: string | undefined): readonly string[] =>
  (text ?? '').split(',').flatMap((part) => part.trim() || []);

export function parseTheme(text: string): Theme {
  const groups = groupsOf(text);
  const main = groups.get('Icon Theme');
  const names = [...listOf(main?.get('Directories')), ...listOf(main?.get('ScaledDirectories'))];
  return {
    parents: listOf(main?.get('Inherits')),
    folders: names.flatMap((name): readonly IconFolder[] => {
      const group = groups.get(name);
      const context = group?.get('Context');
      if (!group || (context !== undefined && context !== 'Applications')) return [];
      return [
        {
          name,
          size: Number(group.get('Size') ?? 0) * Number(group.get('Scale') ?? 1),
          scalable: group.get('Type') === 'Scalable',
        },
      ];
    }),
  };
}

/** Pictures that can be scaled, then the smallest that is large enough, then the largest. */
export function byFit(folders: readonly IconFolder[], size: number): readonly IconFolder[] {
  const rank = (folder: IconFolder): number =>
    folder.scalable ? 0 : folder.size >= size ? folder.size : 1e6 - folder.size;
  return folders.toSorted((a, b) => rank(a) - rank(b));
}

/** Finds the pictures of programs in the icon themes of the system. */
export class IconThemes {
  private readonly themes = new Map<string, Promise<Theme | undefined>>();
  private readonly roots: readonly string[];
  private readonly pixmaps: readonly string[];

  constructor(
    private readonly env: Env,
    private readonly theme = env.YUZUOS_ICON_THEME ?? 'hicolor',
    private readonly size = 256,
  ) {
    const folders = dataFolders(env);
    this.roots = [
      join(env.HOME ?? homedir(), '.icons'),
      ...folders.map((folder) => join(folder, 'icons')),
    ];
    this.pixmaps = folders.map((folder) => join(folder, 'pixmaps'));
  }

  async find(icon: string): Promise<string | undefined> {
    if (isAbsolute(icon)) return this.first([icon]);
    // Old programs name the file, not the icon.
    const name = icon.replace(/\.(png|svg|xpm)$/, '');
    for (const theme of await this.chain()) {
      const known = await this.read(theme);
      if (!known) continue;
      const files = byFit(known.folders, this.size).flatMap((folder) =>
        this.roots.flatMap((root) =>
          ['svg', 'png'].map((type) => join(root, theme, folder.name, `${name}.${type}`)),
        ),
      );
      const found = await this.first(files);
      if (found) return found;
    }
    return this.first(
      this.pixmaps.flatMap((folder) => [`${folder}/${name}.svg`, `${folder}/${name}.png`]),
    );
  }

  /** The theme and those it builds on; `hicolor` ends every chain. */
  private async chain(): Promise<readonly string[]> {
    const chain: string[] = [];
    const visit = async (name: string): Promise<void> => {
      if (chain.includes(name) || name === 'hicolor') return;
      chain.push(name);
      for (const parent of (await this.read(name))?.parents ?? []) await visit(parent);
    };
    await visit(this.theme);
    return [...chain, 'hicolor'];
  }

  private read(name: string): Promise<Theme | undefined> {
    const known = this.themes.get(name);
    if (known) return known;
    const theme = (async () => {
      for (const root of this.roots) {
        const text = await orNothing(readFile(join(root, name, 'index.theme'), 'utf8'));
        if (text !== undefined) return parseTheme(text);
      }
      return undefined;
    })();
    this.themes.set(name, theme);
    return theme;
  }

  private async first(files: readonly string[]): Promise<string | undefined> {
    for (const file of files) {
      if ((await orNothing(access(file).then(() => true))) === true) return file;
    }
    return undefined;
  }
}
