/*
 * KazumiGX
 * Licensed under the GNU General Public License v3.0 or later; see LICENSE.
 * SPDX-License-Identifier: GPL-3.0-or-later.
 *
 * Lists the upstream changes still waiting for a decision: commits on each source's paths after
 * its `lastReviewed` checkpoint that no ledger entry covers. Read-only; it reads GitHub through
 * the `gh` CLI and changes nothing.
 *
 *   node tooling/upstream/scan.ts [--source gpui] [--limit 50] [--json]
 */

import { spawnSync } from 'node:child_process';
import { type Ledger, type Source, readLedger } from './ledger.ts';

export interface UpstreamCommit {
  readonly source: string;
  readonly sha: string;
  readonly date: string;
  readonly title: string;
  readonly pr?: string;
}

/** Commits on `branch` touching `path` ('' for any) committed after `since`, any order. */
export type FetchCommits = (
  repo: string,
  branch: string,
  path: string,
  since: string,
) => readonly { sha: string; date: string; title: string }[];

/** The pull request a commit title names with a trailing `(#N)`. */
export function pullRequestOf(source: Source, title: string): string | undefined {
  const match = /\(#(\d+)\)\s*$/.exec(title);
  if (!match) return undefined;
  const number = Number(match[1]);
  const repo =
    source.foreignPrs && number >= source.foreignPrs.from ? source.foreignPrs.repo : source.repo;
  return `https://github.com/${repo}/pull/${number}`;
}

/** Commits of `name` after its review checkpoint that no entry covers, oldest first. */
export function pending(ledger: Ledger, name: string, fetch: FetchCommits): UpstreamCommit[] {
  const source = ledger.sources[name];
  if (!source) throw new Error(`unknown source ${name}`);
  const covered = new Set<string>();
  const coveredPrs = new Set<string>();
  for (const entry of ledger.entries) {
    covered.add(entry.commit);
    for (const commit of Object.values(entry.mirrors ?? {})) covered.add(commit);
    if (entry.pr) coveredPrs.add(entry.pr);
  }
  const checkpoint = source.lastReviewed;
  const found = new Map<string, UpstreamCommit>();
  for (const path of source.paths.length > 0 ? source.paths : ['']) {
    for (const commit of fetch(source.repo, source.branch, path, checkpoint.date)) {
      if (commit.date <= checkpoint.date || commit.sha === checkpoint.commit) continue;
      if (covered.has(commit.sha) || found.has(commit.sha)) continue;
      const pr = pullRequestOf(source, commit.title);
      if (pr && coveredPrs.has(pr)) continue;
      found.set(commit.sha, { source: name, ...commit, ...(pr ? { pr } : {}) });
    }
  }
  return [...found.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Reads commits through `gh api`, which uses the caller's GitHub login. */
export const ghCommits: FetchCommits = (repo, branch, path, since) => {
  const query = new URLSearchParams({ sha: branch, since, per_page: '100' });
  if (path) query.set('path', path);
  const result = spawnSync(
    'gh',
    [
      'api',
      '--paginate',
      `repos/${repo}/commits?${query.toString()}`,
      '--jq',
      '.[] | [.sha, .commit.committer.date, (.commit.message | split("\\n")[0])] | @tsv',
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.status !== 0) throw new Error(`gh api failed for ${repo}: ${result.stderr.trim()}`);
  return result.stdout
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [sha = '', date = '', title = ''] = line.split('\t');
      return { sha, date, title };
    });
};

function main(argv: readonly string[]): number {
  const option = (flag: string) => {
    const index = argv.indexOf(flag);
    return index >= 0 ? argv[index + 1] : undefined;
  };
  const ledger = readLedger();
  const only = option('--source');
  const limit = Number(option('--limit') ?? 'Infinity');
  const names = only ? [only] : Object.keys(ledger.sources);
  const commits = names.flatMap((name) => pending(ledger, name, ghCommits).slice(0, limit));
  if (argv.includes('--json')) {
    console.log(JSON.stringify(commits, null, 2));
    return 0;
  }
  for (const name of names) {
    const own = commits.filter((commit) => commit.source === name);
    const source = ledger.sources[name];
    console.log(`## ${name} (${source?.repo}) — ${own.length} after ${source?.lastReviewed.date}`);
    for (const commit of own)
      console.log(`- ${commit.date.slice(0, 10)} ${commit.sha.slice(0, 10)} ${commit.title}`);
  }
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(main(process.argv.slice(2)));
