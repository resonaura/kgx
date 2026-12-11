/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import { type Ledger, readLedger, validateLedger } from './ledger.ts';
import { type FetchCommits, pending, pullRequestOf } from './scan.ts';

const sha = (digit: string) => digit.repeat(40);

const ledger: Ledger = {
  sources: {
    gpui: {
      repo: 'zed-industries/gpui',
      branch: 'main',
      paths: [],
      foreignPrs: { from: 10000, repo: 'zed-industries/zed' },
      base: { commit: sha('a'), date: '2026-08-26T08:42:18Z' },
      lastReviewed: { commit: sha('b'), date: '2026-09-01T00:00:00Z' },
      lastIntegrated: { commit: sha('a'), date: '2026-08-26T08:42:18Z' },
    },
  },
  entries: [
    {
      source: 'gpui',
      commit: sha('c'),
      pr: 'https://github.com/zed-industries/zed/pull/67917',
      date: '2026-12-07T13:37:39Z',
      title: 'gpui: Add per-window glyph cache (#67917)',
      categories: ['PERFORMANCE'],
      subsystems: ['text_system'],
      state: 'done',
      decision: 'ADAPTED',
      summary: 'cache',
      applicability: 'yes',
      overlap: 'none',
      reason: 'faster',
      kgxFiles: ['window.rs'],
      tests: 'pass',
      benchmarks: 'measured',
      license: 'Apache-2.0',
    },
  ],
};

describe('upstream ledger', () => {
  it('in the repository is consistent', () => {
    expect(validateLedger(readLedger())).toEqual([]);
  });

  it('rejects unknown decisions, empty reasons and ported changes without evidence', () => {
    const [entry] = ledger.entries;
    if (!entry) throw new Error('fixture has an entry');
    const broken: Ledger = {
      ...ledger,
      entries: [
        { ...entry, decision: 'MERGED' as never, reason: ' ' },
        { ...entry, commit: sha('d'), kgxFiles: [], tests: '' },
      ],
    };
    expect(validateLedger(broken)).toEqual([
      'entries[0] gpui: Add per-window glyph cache (#67917): unknown decision MERGED',
      'entries[0] gpui: Add per-window glyph cache (#67917): reason is empty',
      'entries[1] gpui: Add per-window glyph cache (#67917): a ported change names the KGX files it changed',
      'entries[1] gpui: Add per-window glyph cache (#67917): a ported change records its test results',
    ]);
  });

  it('rejects checkpoints that run ahead of review', () => {
    const source = ledger.sources.gpui;
    if (!source) throw new Error('fixture has a source');
    const ahead: Ledger = {
      ...ledger,
      sources: {
        gpui: { ...source, lastIntegrated: { commit: sha('e'), date: '2026-10-01T00:00:00Z' } },
      },
    };
    expect(validateLedger(ahead)).toEqual(['gpui: integrated past what was reviewed']);
  });
});

describe('upstream scan', () => {
  it('maps foreign pull request numbers to the repository they came from', () => {
    const source = ledger.sources.gpui;
    if (!source) throw new Error('fixture has a source');
    expect(pullRequestOf(source, 'gpui: Fix (#354)')).toBe(
      'https://github.com/zed-industries/gpui/pull/354',
    );
    expect(pullRequestOf(source, 'gpui: Cache (#67917)')).toBe(
      'https://github.com/zed-industries/zed/pull/67917',
    );
    expect(pullRequestOf(source, 'Merge branch main')).toBeUndefined();
  });

  it('lists what no entry covers after the review checkpoint, oldest first', () => {
    const fetch: FetchCommits = () => [
      { sha: sha('f'), date: '2026-12-10T00:00:00Z', title: 'gpui: Later (#354)' },
      { sha: sha('9'), date: '2026-12-07T13:37:39Z', title: 'gpui: Glyph cache (#67917)' },
      { sha: sha('c'), date: '2026-12-07T13:37:39Z', title: 'recorded commit' },
      { sha: sha('b'), date: '2026-09-01T00:00:00Z', title: 'the checkpoint itself' },
      { sha: sha('8'), date: '2026-08-30T00:00:00Z', title: 'reviewed already' },
      { sha: sha('7'), date: '2026-10-02T00:00:00Z', title: 'gpui: Earlier (#300)' },
      { sha: sha('7'), date: '2026-10-02T00:00:00Z', title: 'gpui: Earlier (#300)' },
    ];
    expect(pending(ledger, 'gpui', fetch).map((commit) => commit.title)).toEqual([
      'gpui: Earlier (#300)',
      'gpui: Later (#354)',
    ]);
  });

  it('asks for each followed path from the review checkpoint', () => {
    const source = ledger.sources.gpui;
    if (!source) throw new Error('fixture has a source');
    const asked: string[] = [];
    const scoped: Ledger = {
      ...ledger,
      sources: { gpui: { ...source, paths: ['crates/gpui', 'crates/gpui_wgpu'] } },
    };
    pending(scoped, 'gpui', (repo, branch, path, since) => {
      asked.push(`${repo}@${branch}:${path} since ${since}`);
      return [];
    });
    expect(asked).toEqual([
      'zed-industries/gpui@main:crates/gpui since 2026-09-01T00:00:00Z',
      'zed-industries/gpui@main:crates/gpui_wgpu since 2026-09-01T00:00:00Z',
    ]);
  });
});
