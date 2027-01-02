// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

use crate::types::{EpisodeItem, MediaItem, MediaKind, SeasonSummary};
use anyhow::Result;
use serde_json::Value;
use std::collections::BTreeMap;

const CINEMETA_BASE: &str = "https://v3-cinemeta.strem.io";
const IMDB_SUGGEST_BASE: &str = "https://v3.sg.media-imdb.com/suggestion";
const WIKIDATA_SPARQL: &str = "https://query.wikidata.org/sparql";

fn is_cinemeta_host(url: &reqwest::Url) -> bool {
    url.scheme() == "https"
        && url.username().is_empty()
        && url.password().is_none()
        && url.domain().is_some_and(|host| {
            host.eq_ignore_ascii_case("v3-cinemeta.strem.io")
                || host.eq_ignore_ascii_case("cinemeta-catalogs.strem.io")
                || host.to_ascii_lowercase().ends_with(".strem.io")
        })
}

async fn get_cinemeta_json(http: &reqwest::Client, initial: &str) -> Result<Value> {
    let mut url = reqwest::Url::parse(initial)?;
    for _ in 0..=3 {
        anyhow::ensure!(is_cinemeta_host(&url), "unexpected Cinemeta host");
        let resp = http.get(url.clone()).send().await?;
        if resp.status().is_redirection() {
            let loc = resp
                .headers()
                .get(reqwest::header::LOCATION)
                .and_then(|v| v.to_str().ok())
                .ok_or_else(|| anyhow::anyhow!("Cinemeta redirect missing Location"))?;
            url = url.join(loc)?;
            continue;
        }
        return Ok(resp.error_for_status()?.json().await?);
    }
    Err(anyhow::anyhow!("too many Cinemeta redirects"))
}

/// Fetches keyless top/genre catalog from Stremio Cinemeta (`https://v3-cinemeta.strem.io`).
pub async fn fetch_cinemeta_catalog(
    http: &reqwest::Client,
    kind: MediaKind,
    genre: Option<&str>,
) -> Result<Vec<MediaItem>> {
    let url = match genre {
        Some(g) if !g.is_empty() && !g.eq_ignore_ascii_case("all") => {
            format!("{CINEMETA_BASE}/catalog/{}/top/genre={}.json", kind.as_str(), g)
        }
        _ => format!("{CINEMETA_BASE}/catalog/{}/top.json", kind.as_str()),
    };
    let json: Value = get_cinemeta_json(http, &url).await?;
    let metas = json
        .get("metas")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    Ok(metas
        .iter()
        .filter_map(|m| parse_cinemeta_meta(m, kind))
        .collect())
}

/// Fetches full canonical metadata (with seasons & episodes for series) from Cinemeta.
pub async fn fetch_cinemeta_meta(
    http: &reqwest::Client,
    kind: MediaKind,
    imdb_id: &str,
) -> Result<Option<MediaItem>> {
    let url = format!("{CINEMETA_BASE}/meta/{}/{imdb_id}.json", kind.as_str());
    let json: Value = get_cinemeta_json(http, &url).await?;
    let Some(meta) = json.get("meta") else {
        return Ok(None);
    };
    Ok(parse_cinemeta_meta(meta, kind))
}

fn normalize_metahub_url(raw: Option<&str>, fallback: String) -> Option<String> {
    let url = match raw {
        Some(s) if s.starts_with("http") => s
            .replace("https://images.metahub.space/", "https://live.metahub.space/")
            .replace("http://images.metahub.space/", "https://live.metahub.space/")
            .replace("/poster/small/", "/poster/medium/")
            .replace("/background/small/", "/background/medium/")
            .replace("/logo/small/", "/logo/medium/"),
        _ => fallback,
    };
    Some(url)
}

#[derive(Debug, Default, Clone)]
pub struct ExternalRatings {
    pub rotten_tomatoes: Option<u32>,
    pub rotten_tomatoes_url: Option<String>,
    pub metacritic: Option<u32>,
}

/// Fetches Rotten Tomatoes (Tomatometer %) and Metacritic (Metascore) scores from Wikidata (`P345`).
pub async fn fetch_wikidata_ratings(
    http: &reqwest::Client,
    imdb_id: &str,
) -> Option<ExternalRatings> {
    if !imdb_id.starts_with("tt") {
        return None;
    }
    let sparql = format!(
        "SELECT ?rtSlug ?score ?methodLabel WHERE {{ \
         ?item wdt:P345 \"{imdb_id}\" . \
         OPTIONAL {{ ?item wdt:P1258 ?rtSlug . }} \
         OPTIONAL {{ ?item p:P444 ?stmt . ?stmt ps:P444 ?score . \
         OPTIONAL {{ ?stmt pq:P459 ?method . ?method rdfs:label ?methodLabel . FILTER(LANG(?methodLabel) = \"en\") }} }} }}"
    );
    let resp = http
        .get(WIKIDATA_SPARQL)
        .query(&[("query", sparql.as_str()), ("format", "json")])
        .header("User-Agent", "YuzuOS-Mediad/0.1 (https://kazumigx.local)")
        .send()
        .await
        .ok()?;
    let json: Value = resp.json().await.ok()?;
    let bindings = json.get("results")?.get("bindings")?.as_array()?;
    let mut out = ExternalRatings::default();
    let mut rt_avg_fallback: Option<u32> = None;
    for b in bindings {
        if out.rotten_tomatoes_url.is_none() {
            if let Some(slug) = b.get("rtSlug").and_then(|v| v.get("value")).and_then(|v| v.as_str()) {
                out.rotten_tomatoes_url = Some(format!(
                    "https://www.rottentomatoes.com/{}",
                    slug.trim_start_matches('/')
                ));
            }
        }
        let score = b.get("score").and_then(|v| v.get("value")).and_then(|v| v.as_str()).unwrap_or("");
        let method = b
            .get("methodLabel")
            .and_then(|v| v.get("value"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if method.contains("tomatometer") {
            if let Some(n) = score.trim_end_matches('%').trim().parse::<f64>().ok() {
                if (0.0..=100.0).contains(&n) {
                    out.rotten_tomatoes = Some(n.round() as u32);
                }
            }
        } else if method.contains("rotten tomatoes") && rt_avg_fallback.is_none() {
            if let Some(num) = score.split('/').next().and_then(|s| s.trim().parse::<f64>().ok()) {
                let pct = (num * 10.0).round();
                if (0.0..=100.0).contains(&pct) {
                    rt_avg_fallback = Some(pct as u32);
                }
            }
        } else if method.contains("metascore") || method.contains("metacritic") {
            if let Some(num) = score.split('/').next().and_then(|s| s.trim().parse::<f64>().ok()) {
                if (0.0..=100.0).contains(&num) {
                    out.metacritic = Some(num.round() as u32);
                }
            }
        }
    }
    if out.rotten_tomatoes.is_none() {
        out.rotten_tomatoes = rt_avg_fallback;
    }
    if out.rotten_tomatoes.is_some() || out.metacritic.is_some() || out.rotten_tomatoes_url.is_some() {
        Some(out)
    } else {
        None
    }
}

pub fn parse_cinemeta_meta(meta: &Value, fallback_kind: MediaKind) -> Option<MediaItem> {
    let imdb_id = meta
        .get("imdb_id")
        .or_else(|| meta.get("id"))
        .and_then(|v| v.as_str())?
        .to_string();
    if imdb_id.is_empty() {
        return None;
    }
    let kind = meta
        .get("type")
        .and_then(|v| v.as_str())
        .map(MediaKind::parse)
        .unwrap_or(fallback_kind);
    let title = meta
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or(&imdb_id)
        .to_string();
    let year = meta
        .get("releaseInfo")
        .and_then(|v| v.as_str())
        .and_then(|s| s.get(..4))
        .and_then(|s| s.parse::<u32>().ok())
        .or_else(|| meta.get("year").and_then(|v| v.as_u64()).map(|n| n as u32))
        .unwrap_or(2024);
    let runtime_min = meta
        .get("runtime")
        .and_then(|v| v.as_str())
        .and_then(|s| s.split_whitespace().next())
        .and_then(|s| s.parse::<u32>().ok());
    let rating = meta
        .get("imdbRating")
        .and_then(|v| v.as_str())
        .and_then(|s| s.parse::<f64>().ok())
        .or_else(|| meta.get("imdbRating").and_then(|v| v.as_f64()));

    let genres = str_array(meta.get("genres").or_else(|| meta.get("genre")));
    let directors = str_array(meta.get("director"));
    let cast = str_array(meta.get("cast"));
    let synopsis = meta
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();

    let mut seasons_map: BTreeMap<u32, Vec<EpisodeItem>> = BTreeMap::new();
    if let Some(videos) = meta.get("videos").and_then(|v| v.as_array()) {
        for v in videos {
            let s = v.get("season").and_then(|n| n.as_u64()).unwrap_or(0) as u32;
            let e = v.get("episode").and_then(|n| n.as_u64()).unwrap_or(0) as u32;
            if s == 0 || e == 0 {
                continue;
            }
            seasons_map.entry(s).or_default().push(EpisodeItem {
                id: v
                    .get("id")
                    .and_then(|x| x.as_str())
                    .map(str::to_string)
                    .unwrap_or_else(|| format!("{imdb_id}:{s}:{e}")),
                season: s,
                episode: e,
                title: v
                    .get("name")
                    .or_else(|| v.get("title"))
                    .and_then(|x| x.as_str())
                    .unwrap_or("Episode")
                    .to_string(),
                overview: v.get("overview").and_then(|x| x.as_str()).map(str::to_string),
                thumbnail: v.get("thumbnail").and_then(|x| x.as_str()).map(str::to_string),
                released: v.get("released").and_then(|x| x.as_str()).map(str::to_string),
                runtime_min,
                progress_ratio: None,
            });
        }
    }
    let seasons: Vec<SeasonSummary> = seasons_map
        .into_iter()
        .map(|(season, mut episodes)| {
            episodes.sort_by_key(|ep| ep.episode);
            SeasonSummary {
                season,
                title: format!("Season {season}"),
                episodes,
            }
        })
        .collect();

    let poster = normalize_metahub_url(
        meta.get("poster").and_then(|v| v.as_str()),
        format!("https://live.metahub.space/poster/medium/{imdb_id}/img"),
    );
    let backdrop = normalize_metahub_url(
        meta.get("background").and_then(|v| v.as_str()),
        format!("https://live.metahub.space/background/medium/{imdb_id}/img"),
    );
    let logo = normalize_metahub_url(
        meta.get("logo").and_then(|v| v.as_str()),
        format!("https://live.metahub.space/logo/medium/{imdb_id}/img"),
    );

    let tmdb_id = meta
        .get("moviedb_id")
        .and_then(|v| v.as_u64().or_else(|| v.as_str()?.parse().ok()))
        .filter(|id| *id > 0);
    Some(MediaItem {
        imdb_id,
        tmdb_id,
        kind,
        title,
        localized_title: None,
        year,
        runtime_min,
        rating,
        rotten_tomatoes: None,
        rotten_tomatoes_url: None,
        metacritic: None,
        genres,
        keywords: Vec::new(),
        directors,
        cast,
        language: "en".to_string(),
        synopsis,
        poster,
        backdrop,
        logo,
        trailer_url: meta
            .get("trailers")
            .and_then(|v| v.as_array())
            .and_then(|arr| arr.first())
            .and_then(|t| t.get("source"))
            .and_then(|v| v.as_str())
            .map(|id| format!("https://www.youtube.com/watch?v={id}")),
        available_providers: Vec::new(),
        is_4k: false,
        in_watchlist: false,
        seasons,
        match_score: None,
        match_reason: None,
        progress: None,
        jellyfin_id: None,
        local_path: None,
    })
}

/// Keyless IMDb Public Suggest search (`https://v3.sg.media-imdb.com/suggestion/{c}/{q}.json`).
pub async fn search_imdb_suggest(http: &reqwest::Client, query: &str) -> Result<Vec<MediaItem>> {
    let clean = query.trim().to_ascii_lowercase();
    let Some(first) = clean.chars().find(|c| c.is_ascii_alphanumeric()) else {
        return Ok(Vec::new());
    };
    let encoded: String = clean
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
        .collect();
    let url = format!("{IMDB_SUGGEST_BASE}/{first}/{encoded}.json");
    let json: Value = http.get(&url).send().await?.error_for_status()?.json().await?;
    let mut items = Vec::new();
    if let Some(arr) = json.get("d").and_then(|v| v.as_array()) {
        for entry in arr {
            let Some(id) = entry.get("id").and_then(|v| v.as_str()) else {
                continue;
            };
            if !id.starts_with("tt") {
                continue;
            }
            let qid = entry.get("qid").and_then(|v| v.as_str()).unwrap_or("movie");
            let kind = if qid.contains("tv") || qid.contains("Series") {
                MediaKind::Series
            } else {
                MediaKind::Movie
            };
            let title = entry.get("l").and_then(|v| v.as_str()).unwrap_or(id).to_string();
            let year = entry.get("y").and_then(|v| v.as_u64()).unwrap_or(2024) as u32;
            let cast: Vec<String> = entry
                .get("s")
                .and_then(|v| v.as_str())
                .map(|s| {
                    s.split(',')
                        .map(|p| p.trim().to_string())
                        .filter(|p| !p.is_empty())
                        .collect()
                })
                .unwrap_or_default();
            let poster = entry
                .get("i")
                .and_then(|i| i.get("imageUrl"))
                .and_then(|v| v.as_str())
                .map(str::to_string);
            items.push(MediaItem {
                imdb_id: id.to_string(),
                tmdb_id: None,
                kind,
                title,
                localized_title: None,
                year,
                runtime_min: None,
                rating: None,
                rotten_tomatoes: None,
                rotten_tomatoes_url: None,
                metacritic: None,
                genres: Vec::new(),
                keywords: Vec::new(),
                directors: Vec::new(),
                cast,
                language: "en".to_string(),
                synopsis: String::new(),
                poster,
                backdrop: None,
                logo: None,
                trailer_url: None,
                available_providers: Vec::new(),
                is_4k: false,
                in_watchlist: false,
                seasons: Vec::new(),
                match_score: None,
                match_reason: None,
                progress: None,
                jellyfin_id: None,
                local_path: None,
            });
        }
    }
    Ok(items)
}

/// Optional keyless Wikidata lookup by IMDb ID (`P345`) for localized titles (e.g., `ru`, `uk`).
pub async fn fetch_wikidata_localized_title(
    http: &reqwest::Client,
    imdb_id: &str,
    lang: &str,
) -> Option<String> {
    if !imdb_id.starts_with("tt") {
        return None;
    }
    let sparql = format!(
        "SELECT ?label WHERE {{ ?item wdt:P345 \"{imdb_id}\" . ?item rdfs:label ?label . FILTER(LANG(?label) = \"{lang}\") }} LIMIT 1"
    );
    let resp = http
        .get(WIKIDATA_SPARQL)
        .query(&[("query", sparql.as_str()), ("format", "json")])
        .header("User-Agent", "YuzuOS-Mediad/0.1 (https://kazumigx.local)")
        .send()
        .await
        .ok()?;
    let json: Value = resp.json().await.ok()?;
    json.get("results")?
        .get("bindings")?
        .as_array()?
        .first()?
        .get("label")?
        .get("value")?
        .as_str()
        .map(str::to_string)
}

fn str_array(val: Option<&Value>) -> Vec<String> {
    val.and_then(|v| v.as_array())
        .map(|arr| arr.iter().filter_map(|x| x.as_str().map(str::to_string)).collect())
        .unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::is_cinemeta_host;
    use reqwest::Url;

    #[test]
    fn cinemeta_redirect_guard_allows_only_stremio_https() {
        assert!(is_cinemeta_host(&Url::parse("https://v3-cinemeta.strem.io/catalog/movie/top.json").unwrap()));
        assert!(is_cinemeta_host(&Url::parse("https://cinemeta-catalogs.strem.io/top/catalog/movie/top.json").unwrap()));
        assert!(!is_cinemeta_host(&Url::parse("http://cinemeta-catalogs.strem.io/top.json").unwrap()));
        assert!(!is_cinemeta_host(&Url::parse("https://evil.example/top.json").unwrap()));
        assert!(!is_cinemeta_host(&Url::parse("https://127.0.0.1/top.json").unwrap()));
    }
}
