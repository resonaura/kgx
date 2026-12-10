/*
 * KazumiGX extraction runner.
 * Copies allowlisted, git-tracked files from a Haus checkout at a pinned revision.
 * Entries marked "patched" have reviewed local edits after extraction: the runner
 * refuses to overwrite them unless --force is given, so re-running never silently
 * discards KazumiGX changes.
 */

import { isUtf8 } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

interface Entry {
  readonly from: string;
  readonly to: string;
  readonly header: boolean;
  readonly patched?: boolean;
  /** Paths relative to `from` (a file or a directory prefix) that stay in Haus. */
  readonly exclude?: readonly string[];
  /** Ordered `[regex, replacement]` pairs applied to text files, e.g. import specifier remaps. */
  readonly rewrites?: readonly (readonly [string, string])[];
}

interface Manifest {
  readonly source: { readonly commit: string };
  readonly entries: readonly Entry[];
  /** Apply local names after source-specific rewrites and to paths within copied trees. */
  readonly names?: readonly (readonly [string, string])[];
  /** Reference snapshots and provenance retain their original names. */
  readonly preserveNames?: readonly string[];
  /** Individual files carrying reviewed KazumiGX edits inside otherwise verbatim trees. */
  readonly protect?: readonly string[];
}

const TEXT_FILE = /\.(m?[jt]sx?|json|toml|lock|rs|md|scss|css|kt|gradle)$/;

function excluded(entry: Entry, rel: string): boolean {
  return (entry.exclude ?? []).some((p) => rel === p || rel.startsWith(`${p}/`));
}

function rewrite(entry: Entry, text: string): string {
  let out = entry.header ? text.replace(HAUS_BANNER, KGX_BANNER) : text;
  for (const [pattern, replacement] of entry.rewrites ?? []) {
    out = out.replace(new RegExp(pattern, 'g'), replacement);
  }
  return out;
}

/** Cargo orders package records and dependency names when it rewrites a lockfile. */
function orderCargoLock(text: string): string {
  const [header, ...packages] = text.split('\n[[package]]\n');
  if (!header || !packages.length) return text;
  const compareNames = (a: string, b: string) => {
    const first = /"([^ "]+)[ "]/.exec(a)?.[1] ?? '';
    const second = /"([^ "]+)[ "]/.exec(b)?.[1] ?? '';
    return first < second ? -1 : first > second ? 1 : 0;
  };
  const records = packages.sort(compareNames).map((record) => {
    const ordered = record
      .trimEnd()
      .replace(/dependencies = \[\n((?: "[^\n]*",\n)+)\]/g, (_section, entries: string) => {
        const dependencies = entries.trimEnd().split('\n').sort(compareNames).join('\n');
        return `dependencies = [\n${dependencies}\n]`;
      });
    return `[[package]]\n${ordered}`;
  });
  return `${header.trimEnd()}\n\n${records.join('\n\n')}\n`;
}

const HAUS_BANNER = ' * Haus — A thoughtful home.';
const KGX_BANNER = ' * KazumiGX — originally developed as part of Haus.';

function parseArgs(argv: readonly string[]): { haus: string; rev?: string; force: boolean } {
  let haus: string | undefined;
  let rev: string | undefined;
  let force = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--haus') haus = argv[++i];
    else if (arg === '--rev') rev = argv[++i];
    else if (arg === '--force') force = true;
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!haus)
    throw new Error('Usage: node tooling/extract/run.ts --haus <path> [--rev <sha>] [--force]');
  return { haus: resolve(haus), rev, force };
}

function git(cwd: string, args: readonly string[]): Buffer {
  return execFileSync('git', args, { cwd, maxBuffer: 1 << 30 });
}

function main(): void {
  const root = resolve(import.meta.dirname, '../..');
  const manifest = JSON.parse(
    readFileSync(join(import.meta.dirname, 'manifest.json'), 'utf8'),
  ) as Manifest;
  const opts = parseArgs(process.argv.slice(2));
  const only = process.env.KGX_EXTRACT_ONLY; // optional: restrict to entries whose `to` starts with this
  const rev = opts.rev ?? manifest.source.commit;
  const protectedFiles = new Set((manifest.protect ?? []).map((p) => join(root, p)));
  const names = (manifest.names ?? []).map(([pattern, replacement]) => ({
    pattern: new RegExp(pattern, 'g'),
    replacement,
  }));
  const rename = (value: string) =>
    names.reduce(
      (current, { pattern, replacement }) => current.replace(pattern, replacement),
      value,
    );
  const preserveNames = new Set(manifest.preserveNames ?? []);
  let written = 0;
  for (const entry of manifest.entries) {
    if (only && !entry.to.startsWith(only)) continue;
    const files = git(opts.haus, ['ls-tree', '-rz', rev, '--', entry.from])
      .toString('utf8')
      .split('\0')
      .filter(Boolean)
      .map((record) => {
        const tab = record.indexOf('\t');
        return { mode: record.slice(0, 6), file: record.slice(tab + 1) };
      });
    if (files.length === 0) throw new Error(`No tracked files at ${rev}:${entry.from}`);
    for (const { mode, file } of files) {
      const rel = files.length === 1 && file === entry.from ? '' : relative(entry.from, file);
      if (excluded(entry, rel)) continue;
      const destination = join(entry.to, rename(rel));
      const dest = join(root, destination);
      if ((entry.patched || protectedFiles.has(dest)) && existsSync(dest) && !opts.force) continue;
      let bytes = git(opts.haus, ['show', `${rev}:${file}`]);
      mkdirSync(dirname(dest), { recursive: true });
      if (mode === '120000') {
        const target = rename(bytes.toString('utf8'));
        try {
          if (readlinkSync(dest) !== target) throw new Error(`Unexpected link at ${dest}`);
        } catch (error) {
          if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) throw error;
          symlinkSync(target, dest);
        }
        written += 1;
        continue;
      }
      if ((entry.header || entry.rewrites) && TEXT_FILE.test(file)) {
        bytes = Buffer.from(rewrite(entry, bytes.toString('utf8')), 'utf8');
      }
      if (
        names.length &&
        !preserveNames.has(destination) &&
        !/^(?:LICENSE|COPYING|NOTICE|THIRD_PARTY)/i.test(file.split('/').at(-1) ?? '') &&
        !bytes.includes(0) &&
        isUtf8(bytes)
      ) {
        const original = bytes.toString('utf8');
        const renamed = rename(original);
        const relocated = renamed !== original && file.endsWith('/Cargo.lock');
        bytes = Buffer.from(relocated ? orderCargoLock(renamed) : renamed, 'utf8');
      }
      if (!existsSync(dest) || !readFileSync(dest).equals(bytes)) writeFileSync(dest, bytes);
      written += 1;
    }
  }
  console.log(`extracted ${written} file(s) from ${rev}`);
}

main();
