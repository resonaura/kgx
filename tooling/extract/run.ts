/*
 * KazumiGX extraction runner.
 * Copies allowlisted, git-tracked files from a Haus checkout at a pinned revision.
 * Entries marked "patched" have reviewed local edits after extraction: the runner
 * refuses to overwrite them unless --force is given, so re-running never silently
 * discards KazumiGX changes.
 */

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';

interface Entry {
  readonly from: string;
  readonly to: string;
  readonly header: boolean;
  readonly patched?: boolean;
}

interface Manifest {
  readonly source: { readonly commit: string };
  readonly entries: readonly Entry[];
  /** Individual files carrying reviewed KazumiGX edits inside otherwise verbatim trees. */
  readonly protect?: readonly string[];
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
  const rev = opts.rev ?? manifest.source.commit;
  const protectedFiles = new Set((manifest.protect ?? []).map((p) => join(root, p)));
  let written = 0;
  for (const entry of manifest.entries) {
    const files = git(opts.haus, ['ls-tree', '-r', '--name-only', rev, '--', entry.from])
      .toString('utf8')
      .split('\n')
      .filter(Boolean);
    if (files.length === 0) throw new Error(`No tracked files at ${rev}:${entry.from}`);
    for (const file of files) {
      const rel = files.length === 1 && file === entry.from ? '' : relative(entry.from, file);
      const dest = join(root, entry.to, rel);
      if ((entry.patched || protectedFiles.has(dest)) && existsSync(dest) && !opts.force) continue;
      let bytes = git(opts.haus, ['show', `${rev}:${file}`]);
      if (entry.header) {
        bytes = Buffer.from(bytes.toString('utf8').replace(HAUS_BANNER, KGX_BANNER), 'utf8');
      }
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, bytes);
      written += 1;
    }
  }
  console.log(`extracted ${written} file(s) from ${rev}`);
}

main();
