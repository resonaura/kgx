// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::{MediaItem, RecommendedRow, RecommenderSignal};
use chrono::{Datelike, Local, Timelike};
use std::collections::{HashMap, HashSet};

const RECENCY_HALF_LIFE_DAYS: f64 = 14.0;
const MMR_LAMBDA: f64 = 0.72;
const STOP_WORDS: &[&str] = &[
    "the", "and", "for", "with", "that", "from", "this", "into", "their", "about", "after",
    "before", "when", "where", "which", "while", "must", "only", "over", "under", "through",
    "been", "have", "were", "they", "them", "will", "would", "there", "story", "world", "life",
];

type SparseVec = HashMap<String, f64>;

/// Computes a normalized multi-feature sparse embedding for a movie/series combining:
/// genres, directors, top cast, release decade, runtime bucket, language/origin, mood tags,
/// and synopsis/keyword TF-IDF terms.
pub fn build_item_embedding(item: &MediaItem, df: &HashMap<String, usize>, total_docs: usize) -> SparseVec {
    let mut vec: SparseVec = HashMap::new();

    for g in &item.genres {
        add_feat(&mut vec, &format!("genre:{}", norm(g)), 2.2);
    }
    for d in &item.directors {
        add_feat(&mut vec, &format!("dir:{}", norm(d)), 1.8);
    }
    for c in item.cast.iter().take(5) {
        add_feat(&mut vec, &format!("cast:{}", norm(c)), 1.1);
    }
    let decade = (item.year / 10) * 10;
    add_feat(&mut vec, &format!("decade:{decade}"), 0.8);

    if let Some(rt) = item.runtime_min {
        let bucket = if rt <= 45 {
            "short"
        } else if rt <= 105 {
            "standard"
        } else if rt <= 145 {
            "feature"
        } else {
            "epic"
        };
        add_feat(&mut vec, &format!("runtime:{bucket}"), 0.75);
    }
    add_feat(&mut vec, &format!("lang:{}", norm(&item.language)), 0.85);
    add_feat(&mut vec, &format!("kind:{}", item.kind.as_str()), 0.6);

    // Mood / pacing signals derived from genres + keywords
    for mood in infer_moods(item) {
        add_feat(&mut vec, &format!("mood:{mood}"), 1.35);
    }

    // Synopsis + explicit keyword TF-IDF
    let mut tf: HashMap<String, usize> = HashMap::new();
    for kw in &item.keywords {
        let k = norm(kw);
        if k.len() >= 3 {
            *tf.entry(k).or_insert(0) += 2;
        }
    }
    for tok in tokenize(&item.synopsis) {
        *tf.entry(tok).or_insert(0) += 1;
    }
    let n_docs = (total_docs.max(1) as f64) + 1.0;
    for (term, count) in tf {
        let doc_freq = *df.get(&term).unwrap_or(&1) as f64;
        let idf = (n_docs / (1.0 + doc_freq)).ln() + 1.0;
        let weight = (1.0 + (count as f64).ln()) * idf * 0.55;
        add_feat(&mut vec, &format!("kw:{term}"), weight);
    }

    l2_normalize(&mut vec);
    vec
}

/// Converts a raw behavioral event into a signed preference weight.
pub fn signal_base_weight(sig: &RecommenderSignal) -> f64 {
    match sig.event_type.as_str() {
        "watch_completion" => {
            if sig.value >= 0.85 {
                3.0
            } else if sig.value >= 0.5 {
                1.2
            } else if sig.value < 0.15 {
                -1.6
            } else {
                0.2
            }
        }
        "rewatch" => 3.5,
        "watchlist_add" => 2.0,
        "like" => 3.2,
        "dislike" => -3.5,
        "detail_dwell" => (sig.value / 45.0).clamp(0.1, 1.2),
        "trailer_watch" => 1.4,
        "skip_from_row" => -0.6,
        _ => 0.0,
    }
}

/// Builds the local hybrid recommender's ranked personalized rows using:
/// 1. Exponential recency decay user taste vector (`exp(-ln(2) * age_days / 14)`).
/// 2. Session time-of-day & weekday/weekend context boost.
/// 3. Cosine similarity + Bayesian IMDb rating smoothing.
/// 4. Maximal Marginal Relevance (MMR) diversity re-ranking.
pub fn rank_personalized_rows(
    catalog: &[MediaItem],
    signals: &[RecommenderSignal],
    now_ms: i64,
    hour_override: Option<u32>,
    weekend_override: Option<bool>,
) -> (Vec<MediaItem>, Vec<RecommendedRow>) {
    if catalog.is_empty() {
        return (Vec::new(), Vec::new());
    }

    let now_local = Local::now();
    let hour = hour_override.unwrap_or_else(|| now_local.hour());
    let is_weekend = weekend_override.unwrap_or_else(|| {
        matches!(now_local.weekday(), chrono::Weekday::Sat | chrono::Weekday::Sun)
    });

    // Document frequencies for synopsis/keyword TF-IDF
    let mut df: HashMap<String, usize> = HashMap::new();
    for item in catalog {
        let mut seen = HashSet::new();
        for kw in &item.keywords {
            seen.insert(norm(kw));
        }
        for tok in tokenize(&item.synopsis) {
            seen.insert(tok);
        }
        for t in seen {
            *df.entry(t).or_insert(0) += 1;
        }
    }

    let embeddings: HashMap<String, SparseVec> = catalog
        .iter()
        .map(|it| (it.imdb_id.clone(), build_item_embedding(it, &df, catalog.len())))
        .collect();

    // Online user taste vector with exponential recency decay + long-term anchor
    let mut user_vec: SparseVec = HashMap::new();
    let mut disliked_ids: HashSet<String> = HashSet::new();
    let mut strong_anchors: Vec<(&MediaItem, f64)> = Vec::new();
    let by_id: HashMap<&str, &MediaItem> = catalog.iter().map(|i| (i.imdb_id.as_str(), i)).collect();

    for sig in signals {
        let base = signal_base_weight(sig);
        if base.abs() < f64::EPSILON {
            continue;
        }
        if sig.event_type == "dislike" {
            disliked_ids.insert(sig.imdb_id.clone());
        }
        let age_days = ((now_ms - sig.created_at_ms).max(0) as f64) / 86_400_000.0;
        let decay = (-std::f64::consts::LN_2 * age_days / RECENCY_HALF_LIFE_DAYS).exp();
        let temporal = 0.25 + 0.75 * decay;
        let weight = base * temporal;

        if let Some(emb) = embeddings.get(&sig.imdb_id) {
            for (k, v) in emb {
                *user_vec.entry(k.clone()).or_insert(0.0) += v * weight;
            }
        }
        if weight >= 1.8 {
            if let Some(it) = by_id.get(sig.imdb_id.as_str()) {
                strong_anchors.push((*it, weight));
            }
        }
    }
    l2_normalize(&mut user_vec);
    let has_taste = !user_vec.is_empty();

    // Score every candidate
    let mut scored: Vec<(MediaItem, f64)> = catalog
        .iter()
        .map(|item| {
            let emb = &embeddings[&item.imdb_id];
            let cos = if has_taste { cosine(&user_vec, emb) } else { 0.35 };
            let bayesian = bayesian_rating(item.rating.unwrap_or(7.4));
            let ctx = context_boost(item, hour, is_weekend);
            let penalty = if disliked_ids.contains(&item.imdb_id) {
                -0.65
            } else {
                0.0
            };
            let raw_score = 0.56 * cos + 0.32 * bayesian + 0.12 * ctx + penalty;
            let match_pct = ((58.0 + (raw_score.clamp(0.0, 1.0) * 41.0)).round() as u32).clamp(55, 99);
            let primary_genre = item
                .genres
                .first()
                .cloned()
                .unwrap_or_else(|| "Curated".to_string());
            let label = if has_taste && cos >= 0.38 {
                format!("Recommended · {primary_genre}")
            } else if item.rating.unwrap_or(0.0) >= 8.0 {
                format!("Top Rated · {primary_genre}")
            } else {
                primary_genre
            };
            let mut enriched = item.clone();
            enriched.match_score = Some(match_pct);
            enriched.match_reason = Some(label);
            (enriched, raw_score)
        })
        .collect();

    scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    let ranked_all: Vec<MediaItem> = scored.iter().map(|(it, _)| it.clone()).collect();

    // Row 1: Top Picks for You (MMR diversity re-ranked)
    let top_picks = mmr_rerank(&scored, &embeddings, 10, MMR_LAMBDA);
    let mut rows = Vec::new();
    if !top_picks.is_empty() {
        rows.push(RecommendedRow {
            id: "top-picks".to_string(),
            title: "Top Picks for You".to_string(),
            reason: Some(if has_taste {
                "Adapted to your recent watches & taste profile".to_string()
            } else {
                "Critically acclaimed picks to calibrate your taste".to_string()
            }),
            items: top_picks,
        });
    }

    // Row 2: Because You Watched <Strongest Recent Anchor>
    strong_anchors.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    if let Some((anchor, _)) = strong_anchors.first() {
        if let Some(anchor_emb) = embeddings.get(&anchor.imdb_id) {
            let mut similar: Vec<(MediaItem, f64)> = scored
                .iter()
                .filter(|(it, _)| it.imdb_id != anchor.imdb_id)
                .map(|(it, base)| {
                    let sim = cosine(anchor_emb, &embeddings[&it.imdb_id]);
                    (it.clone(), sim * 0.8 + base * 0.2)
                })
                .collect();
            similar.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
            let picked = mmr_rerank(&similar, &embeddings, 8, 0.78);
            if !picked.is_empty() {
                rows.push(RecommendedRow {
                    id: format!("because-{}", anchor.imdb_id),
                    title: format!("Because You Watched {}", anchor.title),
                    reason: Some(format!("Similar atmosphere and themes to {}", anchor.title)),
                    items: picked,
                });
            }
        }
    }

    // Row 3: Context Row (Late-Night / Weekend Cinema)
    let ctx_title = if !is_weekend && (hour >= 21 || hour < 5) {
        "Easy Watches for Late Nights"
    } else if is_weekend {
        "Weekend Epics & Deep Worlds"
    } else {
        "Atmospheric Picks for Tonight"
    };
    let mut ctx_scored: Vec<(MediaItem, f64)> = scored
        .iter()
        .map(|(it, base)| (it.clone(), context_boost(it, hour, is_weekend) * 0.65 + base * 0.35))
        .collect();
    ctx_scored.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    rows.push(RecommendedRow {
        id: "context-row".to_string(),
        title: ctx_title.to_string(),
        reason: Some("Tailored to time of day & session length".to_string()),
        items: mmr_rerank(&ctx_scored, &embeddings, 8, 0.70),
    });

    // Row 4: Hidden Gems (high rating, lower mainstream overlap)
    let mut gems: Vec<(MediaItem, f64)> = scored
        .iter()
        .filter(|(it, _)| it.rating.unwrap_or(0.0) >= 7.5)
        .map(|(it, base)| {
            let bonus = if it.year <= 2021 { 0.18 } else { 0.05 };
            (it.clone(), base + bonus)
        })
        .collect();
    gems.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
    if !gems.is_empty() {
        rows.push(RecommendedRow {
            id: "hidden-gems".to_string(),
            title: "Hidden Gems".to_string(),
            reason: Some("High-rated standouts outside the usual feed".to_string()),
            items: mmr_rerank(&gems, &embeddings, 8, 0.65),
        });
    }

    (ranked_all, rows)
}

/// Maximal Marginal Relevance (MMR) diversity re-ranking: balances relevance against similarity
/// to already-picked titles so no row turns into clones of a single franchise.
pub fn mmr_rerank(
    candidates: &[(MediaItem, f64)],
    embeddings: &HashMap<String, SparseVec>,
    k: usize,
    lambda: f64,
) -> Vec<MediaItem> {
    let mut remaining: Vec<&(MediaItem, f64)> = candidates.iter().collect();
    let mut selected: Vec<MediaItem> = Vec::with_capacity(k.min(remaining.len()));

    while selected.len() < k && !remaining.is_empty() {
        let mut best_idx = 0usize;
        let mut best_mmr = f64::NEG_INFINITY;

        for (idx, (cand, rel)) in remaining.iter().enumerate() {
            let max_sim = selected
                .iter()
                .map(|picked| {
                    let s = cosine(&embeddings[&cand.imdb_id], &embeddings[&picked.imdb_id]);
                    // Penalize same director slightly extra to keep carousels varied
                    let same_dir = !cand.directors.is_empty()
                        && cand.directors.iter().any(|d| picked.directors.contains(d));
                    if same_dir { (s + 0.25).min(1.0) } else { s }
                })
                .fold(0.0_f64, f64::max);

            let mmr = lambda * rel - (1.0 - lambda) * max_sim;
            if mmr > best_mmr {
                best_mmr = mmr;
                best_idx = idx;
            }
        }
        let (chosen, _) = remaining.remove(best_idx);
        selected.push(chosen.clone());
    }
    selected
}

fn bayesian_rating(rating: f64) -> f64 {
    // Bayesian smoothing toward prior C=7.2 with virtual weight m=30, v=120
    let smoothed = (120.0 * rating + 30.0 * 7.2) / 150.0;
    ((smoothed - 5.0) / 4.5).clamp(0.0, 1.0)
}

fn context_boost(item: &MediaItem, hour: u32, is_weekend: bool) -> f64 {
    let rt = item.runtime_min.unwrap_or(110);
    let genres_lower: Vec<String> = item.genres.iter().map(|g| norm(g)).collect();
    if !is_weekend && (hour >= 21 || hour < 5) {
        let short_bonus = if rt <= 60 { 0.45 } else if rt <= 105 { 0.2 } else { -0.1 };
        let mood_bonus = if genres_lower.iter().any(|g| g == "comedy" || g == "thriller" || g == "mystery") {
            0.35
        } else {
            0.05
        };
        (0.35_f64 + short_bonus + mood_bonus).clamp(0.0, 1.0)
    } else if is_weekend {
        let epic_bonus = if rt >= 120 { 0.4 } else { 0.15 };
        let genre_bonus = if genres_lower.iter().any(|g| g == "sci-fi" || g == "adventure" || g == "drama") {
            0.35
        } else {
            0.1
        };
        (0.3_f64 + epic_bonus + genre_bonus).clamp(0.0, 1.0)
    } else {
        0.5
    }
}

fn infer_moods(item: &MediaItem) -> Vec<&'static str> {
    let mut out = Vec::new();
    let lower: Vec<String> = item.genres.iter().map(|g| norm(g)).collect();
    let syn = item.synopsis.to_ascii_lowercase();
    if lower.iter().any(|g| g == "thriller" || g == "mystery" || g == "crime") || syn.contains("dark") {
        out.push("tense");
    }
    if lower.iter().any(|g| g == "sci-fi" || g == "fantasy" || g == "adventure") {
        out.push("immersive");
    }
    if lower.iter().any(|g| g == "comedy" || g == "animation" || g == "family") {
        out.push("lighthearted");
    }
    if lower.iter().any(|g| g == "drama" || g == "biography" || g == "history") {
        out.push("cerebral");
    }
    out
}

fn tokenize(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .map(|s| s.to_ascii_lowercase())
        .filter(|s| s.len() >= 4 && !STOP_WORDS.contains(&s.as_str()))
        .collect()
}

fn norm(s: &str) -> String {
    s.trim().to_ascii_lowercase()
}

fn add_feat(vec: &mut SparseVec, key: &str, value: f64) {
    *vec.entry(key.to_string()).or_insert(0.0) += value;
}

fn l2_normalize(vec: &mut SparseVec) {
    let norm_sq: f64 = vec.values().map(|v| v * v).sum();
    if norm_sq > 0.0 {
        let inv = 1.0 / norm_sq.sqrt();
        for v in vec.values_mut() {
            *v *= inv;
        }
    }
}

pub fn cosine(a: &SparseVec, b: &SparseVec) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let (small, large) = if a.len() <= b.len() { (a, b) } else { (b, a) };
    small
        .iter()
        .filter_map(|(k, v)| large.get(k).map(|lv| v * lv))
        .sum()
}
