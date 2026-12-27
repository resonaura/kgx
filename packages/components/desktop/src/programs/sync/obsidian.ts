/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { EditorDisk } from '../editor/host.js';

/**
 * Obsidian Vault connector scanning any local or virtual disk folder recursively while ignoring
 * `.obsidian`, `.trash`, and hidden directories, parsing YAML frontmatter, tags, and `[[wikilinks]]`,
 * and supporting bidirectional read/write sync with `Notes`.
 */

const decoder = new TextDecoder();
const encoder = new TextEncoder();

export interface ObsidianNote {
  readonly path: string;
  readonly relativePath: string;
  readonly title: string;
  readonly folder: string;
  readonly markdown: string;
  readonly body: string;
  readonly tags: readonly string[];
  readonly wikilinks: readonly string[];
  readonly frontmatter: Readonly<Record<string, string>>;
  readonly modified: number;
}

const FRONTMATTER_RE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const WIKILINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g;
const INLINE_TAG_RE = /(?:^|[\s(])#([a-zA-Z][\w/-]*)/g;

/** Extracts YAML frontmatter key/values, `#tags`, and `[[wikilinks]]` from an Obsidian note. */
export function parseObsidianNote(
  raw: string,
  path: string,
  vaultRoot: string,
  modified = Date.now(),
): ObsidianNote {
  const normalized = raw.replaceAll('\r\n', '\n');
  const rootPrefix = vaultRoot.replace(/\/+$/, '') + '/';
  const relativePath = path.startsWith(rootPrefix) ? path.slice(rootPrefix.length) : path;
  const parts = relativePath.split('/');
  const fileName = parts.at(-1) ?? 'Untitled.md';
  const titleFromFile = fileName.replace(/\.(md|markdown)$/i, '');
  const folder = parts.length > 1 ? parts.slice(0, -1).join('/') : 'Obsidian';

  const frontmatter: Record<string, string> = {};
  const tagSet = new Set<string>();
  let body = normalized;

  const fmMatch = FRONTMATTER_RE.exec(normalized);
  if (fmMatch?.[1] !== undefined) {
    body = normalized.slice(fmMatch[0].length);
    let inTagsList = false;
    for (const line of fmMatch[1].split('\n')) {
      const listMatch = /^\s*-\s+(.+)$/.exec(line);
      if (inTagsList && listMatch?.[1]) {
        tagSet.add(listMatch[1].trim().replace(/^#/, ''));
        continue;
      }
      const colon = line.indexOf(':');
      if (colon <= 0) {
        inTagsList = false;
        continue;
      }
      const key = line.slice(0, colon).trim().toLowerCase();
      const val = line.slice(colon + 1).trim();
      inTagsList = key === 'tags' && val === '';
      if (val) {
        frontmatter[key] = val.replace(/^["']|["']$/g, '');
        if (key === 'tags') {
          const items = val
            .replace(/^\[|\]$/g, '')
            .split(',')
            .map((t) => t.trim().replace(/^["'#]+|["']+$/g, ''))
            .filter(Boolean);
          for (const t of items) tagSet.add(t);
        }
      }
    }
  }

  for (const m of body.matchAll(INLINE_TAG_RE)) {
    if (m[1]) tagSet.add(m[1]);
  }
  const wikilinks = [...new Set([...body.matchAll(WIKILINK_RE)].map((m) => m[1]!.trim()))];
  const headingMatch = /^#\s+(.+)$/m.exec(body);
  const title = frontmatter.title ?? headingMatch?.[1]?.trim() ?? titleFromFile;

  return {
    path,
    relativePath,
    title,
    folder,
    markdown: normalized,
    body,
    tags: [...tagSet],
    wikilinks,
    frontmatter,
    modified,
  };
}

export class ObsidianVaultClient {
  readonly vaultPath: string;
  private readonly disk: EditorDisk;

  constructor(disk: EditorDisk, vaultPath: string) {
    this.disk = disk;
    this.vaultPath = vaultPath.replace(/\/+$/, '');
  }

  /** Checks whether `.obsidian` exists or the vault folder is readable on disk. */
  async verifyVault(): Promise<{ readonly ok: boolean; readonly hasConfigDir: boolean }> {
    try {
      const entries = await this.disk.list(this.vaultPath);
      const hasConfigDir =
        entries.some((e) => e.name === '.obsidian') ||
        (await this.disk.exists(`${this.vaultPath}/.obsidian`));
      return { ok: true, hasConfigDir };
    } catch {
      return { ok: false, hasConfigDir: false };
    }
  }

  private async scanDir(folder: string, depth: number, out: ObsidianNote[]): Promise<void> {
    if (depth > 6) return;
    let entries;
    try {
      entries = await this.disk.list(folder);
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === '.obsidian' || entry.name === '.trash') {
        continue;
      }
      if (entry.kind === 'folder') {
        await this.scanDir(entry.path, depth + 1, out);
      } else if (/\.(md|markdown)$/i.test(entry.name)) {
        try {
          const bytes = await this.disk.read(entry.path);
          out.push(
            parseObsidianNote(
              decoder.decode(bytes),
              entry.path,
              this.vaultPath,
              entry.modified ?? Date.now(),
            ),
          );
        } catch {
          // Skip unreadable files cleanly.
        }
      }
    }
  }

  /** Lists all Markdown notes across the Obsidian vault. */
  async listNotes(): Promise<readonly ObsidianNote[]> {
    const notes: ObsidianNote[] = [];
    await this.scanDir(this.vaultPath, 0, notes);
    return notes.sort((a, b) => b.modified - a.modified);
  }

  /** Writes or updates a Markdown note inside the Obsidian vault. */
  async writeNote(relativePath: string, markdown: string): Promise<string> {
    const cleanRel = relativePath.replace(/^\/+/, '');
    const fullPath = `${this.vaultPath}/${cleanRel.endsWith('.md') ? cleanRel : `${cleanRel}.md`}`;
    await this.disk.write(fullPath, encoder.encode(markdown));
    return fullPath;
  }
}
