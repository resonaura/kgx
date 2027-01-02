/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { isBrowserHttpOrigin, wrapWithDevProxy } from './rsnra-types.js';
import type { LyricLine, LyricWord, LyricsDocument, MusicTrack } from './types.js';

export function parseTimestampMs(raw: string): number | null {
  const s = raw.trim().replace(/s$/i, '');
  const parts = s.split(':');
  if (parts.length === 1) {
    const sec = Number.parseFloat(parts[0] ?? '');
    return Number.isFinite(sec) ? Math.round(sec * 1000) : null;
  }
  if (parts.length === 2) {
    const min = Number.parseInt(parts[0] ?? '', 10);
    const sec = Number.parseFloat(parts[1] ?? '');
    return Number.isFinite(min) && Number.isFinite(sec)
      ? min * 60_000 + Math.round(sec * 1000)
      : null;
  }
  if (parts.length === 3) {
    const hr = Number.parseInt(parts[0] ?? '', 10);
    const min = Number.parseInt(parts[1] ?? '', 10);
    const sec = Number.parseFloat(parts[2] ?? '');
    return Number.isFinite(hr) && Number.isFinite(min) && Number.isFinite(sec)
      ? hr * 3_600_000 + min * 60_000 + Math.round(sec * 1000)
      : null;
  }
  return null;
}

/** Parses standard LRC (`[mm:ss.xx]`) and enhanced word-synced LRC (`<mm:ss.xx>word`). */
export function parseLrc(raw: string): readonly LyricLine[] {
  const lines: { startMs: number; endMs?: number; text: string; words: LyricWord[] }[] = [];
  for (const row of raw.split(/\r?\n/)) {
    let rest = row.trim();
    const stamps: number[] = [];
    while (rest.startsWith('[')) {
      const close = rest.indexOf(']');
      if (close < 0) break;
      const ms = parseTimestampMs(rest.slice(1, close));
      if (ms === null) break;
      stamps.push(ms);
      rest = rest.slice(close + 1);
    }
    if (stamps.length === 0) continue;
    const body = rest.trim();
    const words: LyricWord[] = [];
    let clean = body;
    if (body.includes('<')) {
      clean = '';
      const re = /<([\d:.]+)>([^<]*)/g;
      let match: RegExpExecArray | null = re.exec(body);
      while (match !== null) {
        const wMs = parseTimestampMs(match[1] ?? '');
        const text = match[2] ?? '';
        clean += text;
        if (wMs !== null && text.trim().length > 0) {
          words.push({ startMs: wMs, endMs: wMs + 360, text });
        }
        match = re.exec(body);
      }
      for (let i = 0; i < words.length - 1; i += 1) {
        words[i] = { ...words[i]!, endMs: words[i + 1]!.startMs };
      }
      clean = clean.trim();
    }
    for (const startMs of stamps) {
      lines.push({ startMs, text: clean, words });
    }
  }
  lines.sort((a, b) => a.startMs - b.startMs);
  for (let i = 0; i < lines.length - 1; i += 1) {
    lines[i]!.endMs = lines[i + 1]!.startMs;
  }
  return lines;
}

function decodeXml(s: string): string {
  return s
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&#39;', "'");
}

/** Parses word-synced TTML (`<p begin="..." end="..."><span begin="..." end="...">...</span></p>`). */
export function parseTtml(xml: string): readonly LyricLine[] {
  const lines: LyricLine[] = [];
  const pRe = /<p\b([^>]*)>([\s\S]*?)<\/p>/gi;
  let pm: RegExpExecArray | null = pRe.exec(xml);
  while (pm !== null) {
    const attrs = pm[1] ?? '';
    const inner = pm[2] ?? '';
    const beginRaw = /\bbegin="([^"]+)"/i.exec(attrs)?.[1];
    const endRaw = /\bend="([^"]+)"/i.exec(attrs)?.[1];
    const startMs = beginRaw ? parseTimestampMs(beginRaw) : null;
    if (startMs !== null) {
      const endMs = endRaw ? (parseTimestampMs(endRaw) ?? undefined) : undefined;
      const words: LyricWord[] = [];
      const sRe = /<span\b([^>]*)>([\s\S]*?)<\/span>/gi;
      let sm: RegExpExecArray | null = sRe.exec(inner);
      while (sm !== null) {
        const sAttrs = sm[1] ?? '';
        const wbRaw = /\bbegin="([^"]+)"/i.exec(sAttrs)?.[1];
        const weRaw = /\bend="([^"]+)"/i.exec(sAttrs)?.[1];
        const wb = wbRaw ? parseTimestampMs(wbRaw) : null;
        if (wb !== null) {
          const we = (weRaw ? parseTimestampMs(weRaw) : null) ?? wb + 320;
          words.push({ startMs: wb, endMs: we, text: decodeXml(sm[2] ?? '') });
        }
        sm = sRe.exec(inner);
      }
      const text =
        words.length > 0
          ? words
              .map((w) => w.text)
              .join(' ')
              .replace(/\s+/g, ' ')
              .trim()
          : decodeXml(inner.replace(/<[^>]+>/g, '')).trim();
      if (text) {
        lines.push({
          startMs,
          ...(endMs !== undefined ? { endMs } : {}),
          text,
          words,
        });
      }
    }
    pm = pRe.exec(xml);
  }
  lines.sort((a, b) => a.startMs - b.startMs);
  return lines;
}

export function activeLyricIndex(lines: readonly LyricLine[], positionMs: number): number {
  let idx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i]!.startMs <= positionMs) idx = i;
    else break;
  }
  return idx;
}

/**
 * Fetches synced lyrics from keyless open APIs in priority order:
 * 1. `rsnra.link` (`/v1/lyrics?artist=...&track=...`)
 * 2. Clashgram / LastWave (`https://clashgram.org/v1/lyrics`, word-synced TTML)
 * 3. LRCLIB (`https://lrclib.net/api/get`, synced LRC + plain fallback)
 */
export async function fetchSyncedLyrics(
  track: MusicTrack,
  options: { readonly rsnraApiBase?: string; readonly fetchFn?: typeof fetch } = {},
): Promise<LyricsDocument> {
  const fetcher = options.fetchFn ?? fetch;
  const useProxy = !options.fetchFn && isBrowserHttpOrigin();
  const rsnraBase = (options.rsnraApiBase ?? 'https://api.rsnra.link/v1').replace(/\/$/, '');

  // 1. rsnra.link native DB lyrics
  try {
    const lyricsUrl = `${rsnraBase}/lyrics?artist=${encodeURIComponent(track.artist)}&track=${encodeURIComponent(track.title)}`;
    const res = await fetcher(wrapWithDevProxy(lyricsUrl, useProxy));
    if (res.ok) {
      const body = (await res.json()) as {
        readonly ok?: boolean;
        readonly data?: {
          readonly synced?: readonly { readonly timestamp: number; readonly text: string }[] | null;
          readonly plain?: string | null;
          readonly source?: string;
        } | null;
      };
      if (body.ok && body.data?.synced && body.data.synced.length > 0) {
        const lines: LyricLine[] = body.data.synced.map((l, idx, arr) => ({
          startMs: l.timestamp,
          ...(arr[idx + 1] ? { endMs: arr[idx + 1]!.timestamp } : {}),
          text: l.text,
          words: [],
        }));
        return {
          kind: 'line-synced',
          source: `rsnra.link/${body.data.source ?? 'db'}`,
          lines,
          ...(body.data.plain ? { plain: body.data.plain } : {}),
          offsetMs: track.lyricsOffsetMs,
        };
      }
      if (body.ok && body.data?.plain?.trim()) {
        return {
          kind: 'plain',
          source: 'rsnra.link',
          lines: [],
          plain: body.data.plain,
          offsetMs: track.lyricsOffsetMs,
        };
      }
    }
  } catch {
    // Fall through to Clashgram & LRCLIB.
  }

  // 2. Clashgram / LastWave (TTML word-synced)
  try {
    const qs = new URLSearchParams({
      artist: track.artist,
      title: track.title,
      ...(track.album ? { album: track.album } : {}),
      ...(track.durationMs > 0 ? { duration: String(Math.round(track.durationMs / 1000)) } : {}),
    });
    const res = await fetcher(`https://clashgram.org/v1/lyrics?${qs.toString()}`);
    if (res.ok) {
      const raw = (await res.text()).trim();
      const parsedJson = raw.startsWith('{')
        ? (JSON.parse(raw) as {
            readonly ttml?: string;
            readonly data?: { readonly ttml?: string };
          })
        : null;
      const ttml = parsedJson
        ? (parsedJson.ttml ?? parsedJson.data?.ttml)
        : raw.startsWith('<')
          ? raw
          : undefined;
      if (ttml) {
        const lines = parseTtml(ttml);
        if (lines.length > 0) {
          return {
            kind: lines.some((l) => l.words.length > 0) ? 'word-synced' : 'line-synced',
            source: 'clashgram',
            lines,
            offsetMs: track.lyricsOffsetMs,
          };
        }
      }
    }
  } catch {
    // Fall through to LRCLIB.
  }

  // 3. LRCLIB keyless synced LRC
  try {
    const qs = new URLSearchParams({
      artist_name: track.artist,
      track_name: track.title,
      ...(track.album ? { album_name: track.album } : {}),
      ...(track.durationMs > 0 ? { duration: String(Math.round(track.durationMs / 1000)) } : {}),
    });
    const res = await fetcher(`https://lrclib.net/api/get?${qs.toString()}`);
    if (res.ok) {
      const data = (await res.json()) as {
        readonly syncedLyrics?: string | null;
        readonly plainLyrics?: string | null;
      };
      if (data.syncedLyrics) {
        const lines = parseLrc(data.syncedLyrics);
        if (lines.length > 0) {
          return {
            kind: lines.some((l) => l.words.length > 0) ? 'word-synced' : 'line-synced',
            source: 'lrclib',
            lines,
            ...(data.plainLyrics ? { plain: data.plainLyrics } : {}),
            offsetMs: track.lyricsOffsetMs,
          };
        }
      }
      if (data.plainLyrics?.trim()) {
        return {
          kind: 'plain',
          source: 'lrclib',
          lines: [],
          plain: data.plainLyrics,
          offsetMs: track.lyricsOffsetMs,
        };
      }
    }
  } catch {
    // No lyrics found online.
  }

  return { kind: 'none', source: 'none', lines: [], offsetMs: track.lyricsOffsetMs };
}
