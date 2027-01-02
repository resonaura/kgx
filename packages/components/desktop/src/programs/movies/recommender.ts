/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { MovieItem, MovieRow, RecommenderSignalInput } from './types.js';

const HALF_LIFE_DAYS = 14;
const MMR_LAMBDA = 0.72;
const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'that',
  'from',
  'this',
  'into',
  'their',
  'about',
  'after',
  'before',
  'when',
  'where',
  'which',
  'while',
  'must',
  'only',
  'over',
  'under',
  'through',
  'been',
  'have',
  'were',
  'they',
  'them',
  'will',
  'would',
  'there',
  'story',
  'world',
  'life',
]);

type SparseVec = Map<string, number>;

function norm(s: string): string {
  return s.trim().toLowerCase();
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9\u0400-\u04ff]+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));
}

function addFeat(vec: SparseVec, key: string, weight: number): void {
  vec.set(key, (vec.get(key) ?? 0) + weight);
}

function l2Normalize(vec: SparseVec): void {
  let sum = 0;
  for (const v of vec.values()) sum += v * v;
  if (sum <= 0) return;
  const inv = 1 / Math.sqrt(sum);
  for (const [k, v] of vec.entries()) vec.set(k, v * inv);
}

export function cosineSimilarity(a: SparseVec, b: SparseVec): number {
  if (a.size === 0 || b.size === 0) return 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  let dot = 0;
  for (const [k, v] of small.entries()) {
    const lv = large.get(k);
    if (lv !== undefined) dot += v * lv;
  }
  return dot;
}

function inferMoods(item: MovieItem): string[] {
  const out: string[] = [];
  const gl = item.genres.map(norm);
  const syn = item.synopsis.toLowerCase();
  if (
    gl.some((g) => g === 'thriller' || g === 'mystery' || g === 'crime') ||
    syn.includes('dark')
  ) {
    out.push('tense');
  }
  if (gl.some((g) => g === 'sci-fi' || g === 'fantasy' || g === 'adventure')) {
    out.push('immersive');
  }
  if (gl.some((g) => g === 'comedy' || g === 'animation' || g === 'family')) {
    out.push('lighthearted');
  }
  if (gl.some((g) => g === 'drama' || g === 'biography' || g === 'history')) {
    out.push('cerebral');
  }
  return out;
}

export function buildMovieEmbedding(
  item: MovieItem,
  df: ReadonlyMap<string, number>,
  totalDocs: number,
): SparseVec {
  const vec: SparseVec = new Map();
  for (const g of item.genres) addFeat(vec, `genre:${norm(g)}`, 2.2);
  for (const d of item.directors) addFeat(vec, `dir:${norm(d)}`, 1.8);
  for (const c of item.cast.slice(0, 5)) addFeat(vec, `cast:${norm(c)}`, 1.1);
  addFeat(vec, `decade:${Math.floor(item.year / 10) * 10}`, 0.8);
  if (item.runtimeMin) {
    const b =
      item.runtimeMin <= 45
        ? 'short'
        : item.runtimeMin <= 105
          ? 'standard'
          : item.runtimeMin <= 145
            ? 'feature'
            : 'epic';
    addFeat(vec, `runtime:${b}`, 0.75);
  }
  addFeat(vec, `lang:${norm(item.language ?? 'en')}`, 0.85);
  addFeat(vec, `kind:${item.kind}`, 0.6);
  for (const m of inferMoods(item)) addFeat(vec, `mood:${m}`, 1.35);

  const tf = new Map<string, number>();
  for (const kw of item.keywords ?? []) {
    const k = norm(kw);
    if (k.length >= 3) tf.set(k, (tf.get(k) ?? 0) + 2);
  }
  for (const tok of tokenize(item.synopsis)) tf.set(tok, (tf.get(tok) ?? 0) + 1);
  const nDocs = Math.max(1, totalDocs) + 1;
  for (const [term, count] of tf.entries()) {
    const docFreq = df.get(term) ?? 1;
    const idf = Math.log(nDocs / (1 + docFreq)) + 1;
    addFeat(vec, `kw:${term}`, (1 + Math.log(count)) * idf * 0.55);
  }
  l2Normalize(vec);
  return vec;
}

export function signalWeight(sig: RecommenderSignalInput): number {
  switch (sig.eventType) {
    case 'watch_completion':
      if (sig.value >= 0.85) return 3.0;
      if (sig.value >= 0.5) return 1.2;
      if (sig.value < 0.15) return -1.6;
      return 0.2;
    case 'rewatch':
      return 3.5;
    case 'watchlist_add':
      return 2.0;
    case 'like':
      return 3.2;
    case 'dislike':
      return -3.5;
    case 'detail_dwell':
      return Math.min(1.2, Math.max(0.1, sig.value / 45));
    case 'trailer_watch':
      return 1.4;
    case 'skip_from_row':
      return -0.6;
  }
}

function bayesianRating(rating: number): number {
  const smoothed = (120 * rating + 30 * 7.2) / 150;
  return Math.max(0, Math.min(1, (smoothed - 5) / 4.5));
}

function contextBoost(item: MovieItem, hour: number, isWeekend: boolean): number {
  const rt = item.runtimeMin ?? 110;
  const gl = item.genres.map(norm);
  if (!isWeekend && (hour >= 21 || hour < 5)) {
    const shortBonus = rt <= 60 ? 0.45 : rt <= 105 ? 0.2 : -0.1;
    const moodBonus = gl.some((g) => g === 'comedy' || g === 'thriller' || g === 'mystery')
      ? 0.35
      : 0.05;
    return Math.max(0, Math.min(1, 0.35 + shortBonus + moodBonus));
  }
  if (isWeekend) {
    const epicBonus = rt >= 120 ? 0.4 : 0.15;
    const genreBonus = gl.some((g) => g === 'sci-fi' || g === 'adventure' || g === 'drama')
      ? 0.35
      : 0.1;
    return Math.max(0, Math.min(1, 0.3 + epicBonus + genreBonus));
  }
  return 0.5;
}

export function mmrRerank(
  candidates: readonly { readonly item: MovieItem; readonly score: number }[],
  embeddings: ReadonlyMap<string, SparseVec>,
  limit: number,
  lambda = MMR_LAMBDA,
): MovieItem[] {
  const remaining = [...candidates];
  const selected: MovieItem[] = [];
  while (selected.length < limit && remaining.length > 0) {
    let bestIdx = 0;
    let bestMmr = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < remaining.length; i += 1) {
      const cand = remaining[i]!;
      let maxSim = 0;
      const candEmb = embeddings.get(cand.item.imdbId);
      for (const picked of selected) {
        const pickedEmb = embeddings.get(picked.imdbId);
        let sim = candEmb && pickedEmb ? cosineSimilarity(candEmb, pickedEmb) : 0;
        const sameDir =
          cand.item.directors.length > 0 &&
          cand.item.directors.some((d) => picked.directors.includes(d));
        if (sameDir) sim = Math.min(1, sim + 0.25);
        if (sim > maxSim) maxSim = sim;
      }
      const mmr = lambda * cand.score - (1 - lambda) * maxSim;
      if (mmr > bestMmr) {
        bestMmr = mmr;
        bestIdx = i;
      }
    }
    const [chosen] = remaining.splice(bestIdx, 1);
    if (chosen) selected.push(chosen.item);
  }
  return selected;
}

/**
 * Local Netflix-grade hybrid recommendation engine (TypeScript mirror of `yuzu-mediad`'s
 * `yuzu-recommender`) powering real-time Browser Testbench re-ranking and unit tests.
 */
export function rankLocalRecommendations(
  catalog: readonly MovieItem[],
  signals: readonly RecommenderSignalInput[],
  options?: {
    readonly nowMs?: number;
    readonly hour?: number;
    readonly isWeekend?: boolean;
  },
): { readonly ranked: readonly MovieItem[]; readonly rows: readonly MovieRow[] } {
  if (catalog.length === 0) return { ranked: [], rows: [] };
  const now = options?.nowMs ?? Date.now();
  const date = new Date(now);
  const hour = options?.hour ?? date.getHours();
  const isWeekend = options?.isWeekend ?? (date.getDay() === 0 || date.getDay() === 6);

  const df = new Map<string, number>();
  for (const item of catalog) {
    const seen = new Set<string>();
    for (const kw of item.keywords ?? []) seen.add(norm(kw));
    for (const tok of tokenize(item.synopsis)) seen.add(tok);
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }

  const embeddings = new Map<string, SparseVec>();
  const byId = new Map<string, MovieItem>();
  for (const item of catalog) {
    embeddings.set(item.imdbId, buildMovieEmbedding(item, df, catalog.length));
    byId.set(item.imdbId, item);
  }

  const userVec: SparseVec = new Map();
  const disliked = new Set<string>();
  const anchors: { readonly item: MovieItem; readonly weight: number }[] = [];

  for (const sig of signals) {
    const base = signalWeight(sig);
    if (Math.abs(base) < 1e-6) continue;
    if (sig.eventType === 'dislike') disliked.add(sig.imdbId);
    const ageDays = Math.max(0, now - (sig.createdAtMs ?? now)) / 86_400_000;
    const decay = Math.exp((-Math.LN2 * ageDays) / HALF_LIFE_DAYS);
    const weight = base * (0.25 + 0.75 * decay);
    const emb = embeddings.get(sig.imdbId);
    if (emb) {
      for (const [k, v] of emb.entries()) {
        userVec.set(k, (userVec.get(k) ?? 0) + v * weight);
      }
    }
    if (weight >= 1.8) {
      const it = byId.get(sig.imdbId);
      if (it) anchors.push({ item: it, weight });
    }
  }
  l2Normalize(userVec);
  const hasTaste = userVec.size > 0;

  const scored = catalog
    .map((item) => {
      const emb = embeddings.get(item.imdbId)!;
      const cos = hasTaste ? cosineSimilarity(userVec, emb) : 0.36;
      const bayesian = bayesianRating(item.rating ?? 7.4);
      const ctx = contextBoost(item, hour, isWeekend);
      const penalty = disliked.has(item.imdbId) ? -0.65 : 0;
      const score = 0.56 * cos + 0.32 * bayesian + 0.12 * ctx + penalty;
      const matchScore = Math.max(
        55,
        Math.min(99, Math.round(58 + Math.max(0, Math.min(1, score)) * 41)),
      );
      const primaryGenre = item.genres[0] ?? 'Curated';
      const label = hasTaste && cos >= 0.38
        ? `Recommended · ${primaryGenre}`
        : (item.rating ?? 0) >= 8.0
          ? `Top Rated · ${primaryGenre}`
          : primaryGenre;
      return {
        item: {
          ...item,
          matchScore,
          matchReason: label,
        },
        score,
      };
    })
    .sort((a, b) => b.score - a.score);

  const ranked = scored.map((s) => s.item);
  const rows: MovieRow[] = [
    {
      id: 'top-picks',
      title: 'Top Picks for You',
      reason: hasTaste
        ? 'Adapted to your recent watches & ratings'
        : 'Acclaimed picks to calibrate your local taste profile',
      items: mmrRerank(scored, embeddings, 10, MMR_LAMBDA),
    },
  ];

  anchors.sort((a, b) => b.weight - a.weight);
  const topAnchor = anchors[0]?.item;
  if (topAnchor) {
    const anchorEmb = embeddings.get(topAnchor.imdbId);
    if (anchorEmb) {
      const similar = scored
        .filter((s) => s.item.imdbId !== topAnchor.imdbId)
        .map((s) => ({
          item: s.item,
          score: 0.8 * cosineSimilarity(anchorEmb, embeddings.get(s.item.imdbId)!) + 0.2 * s.score,
        }))
        .sort((a, b) => b.score - a.score);
      rows.push({
        id: `because-${topAnchor.imdbId}`,
        title: `Because You Watched ${topAnchor.title}`,
        reason: `Atmospheric & thematic match to ${topAnchor.title}`,
        items: mmrRerank(similar, embeddings, 8, 0.78),
      });
    }
  }

  const ctxTitle =
    !isWeekend && (hour >= 21 || hour < 5)
      ? 'Dark Thrillers & Easy Watches for Late Nights'
      : isWeekend
        ? 'Weekend Epics & Deep Worlds'
        : 'Atmospheric Picks for Tonight';
  const ctxScored = scored
    .map((s) => ({
      item: s.item,
      score: 0.65 * contextBoost(s.item, hour, isWeekend) + 0.35 * s.score,
    }))
    .sort((a, b) => b.score - a.score);
  rows.push({
    id: 'context-row',
    title: ctxTitle,
    reason: 'Tailored to time of day & session pacing',
    items: mmrRerank(ctxScored, embeddings, 8, 0.7),
  });

  const gems = scored
    .filter((s) => (s.item.rating ?? 0) >= 7.6)
    .map((s) => ({ item: s.item, score: s.score + (s.item.year <= 2021 ? 0.18 : 0.05) }))
    .sort((a, b) => b.score - a.score);
  if (gems.length > 0) {
    rows.push({
      id: 'hidden-gems',
      title: 'Hidden Gems',
      reason: 'High-rated standouts with diverse voices',
      items: mmrRerank(gems, embeddings, 8, 0.65),
    });
  }

  return { ranked, rows };
}
