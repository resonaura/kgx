// SPDX-License-Identifier: Apache-2.0
import { createInterface } from 'node:readline';
import { Window } from 'happy-dom';
import jquery from 'jquery';
import adapter from '../../../scripts/cinema/runtime.js' with { type: 'text' };
import support from '../../../scripts/cinema/extension.js' with { type: 'text' };

const writeRaw = process.stdout.write.bind(process.stdout);
const write = (message) => writeRaw(JSON.stringify(message) + '\n');
const noop = () => {};
console.log = noop;
console.info = noop;
console.warn = noop;
console.error = noop;
console.debug = noop;
const replies = new Map();
let sequence = 0;
const inputLines = createInterface({ input: process.stdin });
const input = await new Promise((resolve, reject) => {
  inputLines.once('line', (line) => {
    try { resolve(JSON.parse(line)); } catch (error) { reject(error); }
  });
  inputLines.once('close', () => reject(new Error('No request')));
});
inputLines.on('line', (line) => {
  try {
    const message = JSON.parse(line);
    replies.get(message.id)?.(message);
  } catch {
    // A malformed broker response cannot match an outstanding request.
  }
});

function connection(win, $) {
  const fetch = async (value, options = {}) => {
    const request = new Request(new URL(value, win.location.href), options);
    if (request.signal.aborted) throw request.signal.reason;
    const id = ++sequence;
    const body = request.body ? await request.text() : null;
    return new Promise((resolve, reject) => {
      const finish = () => {
        replies.delete(id);
        request.signal.removeEventListener('abort', abort);
      };
      const abort = () => { finish(); reject(request.signal.reason); };
      request.signal.addEventListener('abort', abort, { once: true });
      replies.set(id, (reply) => {
        finish();
        if (!reply.status) return reject(new Error('Request failed'));
        const empty = [204, 205, 304].includes(reply.status);
        resolve(new Response(empty ? null : reply.body, {
          status: reply.status,
          headers: reply.headers,
        }));
      });
      write({ kind: 'request', id, url: request.url, method: request.method,
        headers: Object.fromEntries(request.headers), body });
    });
  };

  $.ajax = (options) => {
    const controller = new AbortController();
    const deferred = $.Deferred();
    const client = deferred.promise({ status: 0, abort: () => controller.abort('abort') });
    const timer = setTimeout(() => controller.abort('timeout'), options.timeout ?? 9000);
    void (async () => {
      try {
        const url = new URL(options.url, win.location.href);
        const method = String(options.type ?? options.method ?? 'GET').toUpperCase();
        const headers = new Headers(options.headers);
        const params = typeof options.data === 'string' ? options.data : $.param(options.data ?? {});
        if (method === 'GET' && params) url.search += (url.search ? '&' : '?') + params;
        if (method === 'POST' && !headers.has('content-type')) {
          headers.set('content-type', 'application/x-www-form-urlencoded; charset=UTF-8');
        }
        const response = await fetch(url, { method, headers, signal: controller.signal,
          body: method === 'POST' ? params : undefined });
        client.status = response.status;
        if (!response.ok) { deferred.reject(client, 'error'); return; }
        const data = options.dataType === 'text' ? await response.text() : await response.json();
        deferred.resolve(data, 'success', client);
      } catch (error) {
        deferred.reject(client, controller.signal.reason ?? 'error', error);
      } finally {
        clearTimeout(timer);
      }
    })();
    return client;
  };
  return fetch;
}

function names(value) {
  const raw = Array.isArray(value) ? value : value ? [value] : [];
  return raw.filter((item) => item && typeof item === 'object').slice(0, 75);
}

function inferLanguage(raw, fallback = 'und') {
  if (typeof fallback === 'string' && fallback && fallback !== 'und') return fallback;
  const text = String(raw ?? '').toLowerCase();
  if (/russian|русск|\bru\b/.test(text)) return 'ru';
  if (/ukrainian|укра|\buk\b|\bua\b/.test(text)) return 'uk';
  if (/english|англ|оригинал|original|\ben\b/.test(text)) return 'en';
  if (/kazakh|казах|\bkk\b|\bkz\b/.test(text)) return 'kk';
  if (/azerbaijani|азербай|\baz\b/.test(text)) return 'az';
  if (/uzbek|узбек|\buz\b/.test(text)) return 'uz';
  return 'und';
}

function cleanProviderName(raw) {
  return String(raw ?? '').replace(/\[[^\]]*\]/g, ' ').replace(/\bVIP\b/gi, ' ')
    .replace(/\b\d+\s*\|\s*\d+\b/g, ' ').replace(/^Источник\s*·\s*/i, '')
    .replace(/\s+\d+$/g, '').replace(/\s+/g, ' ').trim();
}
function isPlayableRow(button) {
  const cls = button?.classes ?? '';
  if (!cls || /\bfilter--|\bsimple-button--filter\b|\bhide\b|\bbutton--play\b|\bview--trailer\b/i.test(cls)) return false;
  return /--voice\b|\bonline-prestige\b|\bonline[-_][a-z0-9]+--full\b|\bonline__item\b/i.test(cls);
}
function pickOnlineComponent(namesList) {
  const excluded = /(?:^|[_-])(iptv|radio|tv|collection|settings|search|favorite|bookmark|trailer)(?:$|[_-])/i;
  return namesList.find((n) => /(?:^|[_-])(online|vod|stream|video)(?:$|[_-])/i.test(n) && !excluded.test(n)) ||
    namesList.find((n) => !excluded.test(n));
}

function inferQualityAndHdr(quality, label, hdrFlag) {
  const text = `${quality ?? ''} ${label ?? ''}`;
  const hdr = hdrFlag === true || /\b(?:HDR10?\+?|Dolby Vision|DV)\b/i.test(text);
  let q = typeof quality === 'string' && quality.trim() ? quality.trim() : 'Auto';
  if (/^auto$/i.test(q)) {
    const m = text.match(/\b(2160p|4K|1440p|1080p|720p|480p|360p)\b/i);
    if (m) q = m[1].toUpperCase() === '4K' ? '4K' : m[1].toLowerCase();
  }
  return { quality: q, hdr };
}

function streams(item, preferred, voice, knownVoices = []) {
  const variants = item?.quality && typeof item.quality === 'object' ? Object.entries(item.quality) : [];
  if (!variants.length) variants.push([item?.quality_label ?? item?.quality, item?.url]);
  const rawDubs = names(item.dubs ?? item.voices);
  const dubs = rawDubs.length
    ? rawDubs.map((d) => { const l = d.label ?? d.title ?? d.name ?? voice ?? 'Original'; return { label: l, language: inferLanguage(l, d.language ?? d.lang), url: d.url }; })
    : knownVoices.length
      ? knownVoices.slice(0, 40).map((label) => ({ label, language: inferLanguage(label) }))
      : voice ? [{ label: voice, language: inferLanguage(voice) }] : [];
  const subtitles = names(item.subtitles).map((s) => {
    const l = s.label ?? s.title ?? s.name ?? 'Subtitles';
    return { label: l, language: inferLanguage(l, s.language ?? s.lang), url: s.url };
  });
  const serverName = cleanProviderName(preferred || item.server || item.provider || item.source_name) || 'Online';
  const voiceLabel = (typeof item.voice_name === 'string' && item.voice_name.trim()) || voice || serverName;
  const result = [];
  for (const [rawQuality, raw] of variants) {
    const value = typeof raw === 'string' ? raw : raw?.url;
    if (typeof value !== 'string' || !URL.canParse(value)) continue;
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password) continue;
    const { quality, hdr } = inferQualityAndHdr(rawQuality, `${voiceLabel} ${item.title ?? ''}`, item.hdr);
    result.push({ label: voiceLabel, server: serverName, quality, hdr, url: url.href, subtitles, dubs });
  }
  return result;
}

async function emulate(plugin, config) {
  const win = new Window({ url: 'https://cinema.yuzu.invalid/', settings: {
    enableJavaScriptEvaluation: true, disableJavaScriptFileLoading: true, disableIframePageLoading: true,
    disableCSSFileLoading: true, suppressInsecureJavaScriptEnvironmentWarning: true,
  } });
  win.cinemaHeadless = true;
  win.console = { log: noop, info: noop, warn: noop, error: noop, debug: noop };
  win.jQuery = jquery(win);
  win.fetch = connection(win, win.jQuery);
  const saved = Object.create(null);
  for (const [key, value] of Object.entries(plugin.storage ?? {})) {
    if (typeof key !== 'string' || key.length >= 128 || Object.keys(saved).length >= 100) continue;
    if (/^online_choice_/.test(key)) continue;
    try { const enc = JSON.stringify(value); if (enc && enc.length <= 16384) saved[key] = JSON.parse(enc); } catch {}
  }
  const provider = String(config.source ?? '');
  const preferredProviders = Array.isArray(config.preferredProviders)
    ? config.preferredProviders.map((s) => cleanProviderName(s).toLowerCase()).filter(Boolean)
    : [];
  const requestedVoice = String(config.voice ?? '');
  const movie = { ...config.movie, source: config.movie.source ?? (typeof config.movie.id === 'number' ? 'tmdb' : 'cub') };
  const info = { sources: [], providers: [], offers: null, authorization: null, errorCount: 0, errors: [], storage: saved };
  const parentRef = win.eval('parent');
  const navigate = (data) => {
    win.dispatchEvent(new win.MessageEvent('message', { data, source: parentRef }));
  };
  let state = 'card';
  let activeProvider = provider;
  let targetProvider = provider;
  let voice = '';
  let knownVoices = [];
  const knownProviders = new Set();
  const triedProviders = new Set();
  let voiceFilterApplied = false;
  let seasonFilterApplied = false;
  let filterMeta = new Map();
  let fallback = [];
  let lastButtons = [];
  let lastClickedSig = '';
  let drillDepth = 0;
  let finish;
  let discovered = [];
  let choiceTimer;
  let voiceWaitTimer;
  let openFallbackTimer;
  let providerFallbackTimer;
  const recordProvider = (raw) => { const c = cleanProviderName(raw); if (c && c.length <= 60) knownProviders.add(c); };
  const recordVoices = (list) => {
    const merged = new Set(knownVoices);
    for (const raw of list) { const c = cleanVoiceText(raw); if (c && c.length <= 80) merged.add(c); }
    knownVoices = [...merged];
  };
  const end = (resolved = []) => {
    if (state === 'done') return;
    state = 'done';
    clearTimeout(choiceTimer); clearTimeout(voiceWaitTimer); clearTimeout(openFallbackTimer); clearTimeout(providerFallbackTimer);
    info.providers = [...knownProviders].slice(0, 24);
    finish(resolved);
  };
  const cleanVoiceText = (raw) =>
    String(raw ?? '').replace(/\[object Object\]\s*/gi, '').replace(/\{title\}\s*/gi, '')
      .replace(/\b[a-z]+_item_mb\b/gi, '').replace(/\d+(?:\.\d+)?\s*Mb\b/gi, '')
      .replace(/\s+/g, ' ').split(/(?=\d{1,2}\s[а-я]+\s\d{4})/i)[0].trim();
  const findFilterButton = () =>
    lastButtons.find((x) => /^(Фильтры|Filter)/i.test(x.text) || /\bfilter--filter\b/.test(x.classes ?? ''));
  const rankIndex = (name) => {
    const low = cleanProviderName(name).toLowerCase();
    const idx = preferredProviders.findIndex((p) => low === p || low.includes(p) || p.includes(low));
    return idx >= 0 ? idx : 999;
  };
  const pickNextUntried = (list) =>
    [...list]
      .filter((p) => !triedProviders.has(p.toLowerCase()))
      .sort((a, b) => rankIndex(a) - rankIndex(b))[0];
  const tryNextProvider = () => {
    if (state === 'done' || provider) return;
    if (activeProvider) triedProviders.add(activeProvider.toLowerCase());
    const next = pickNextUntried(knownProviders);
    const filter = findFilterButton();
    if (!next || !filter) return;
    triedProviders.add(next.toLowerCase());
    targetProvider = next; voiceFilterApplied = false; seasonFilterApplied = false;
    knownVoices = []; voice = ''; filterMeta.clear();
    lastClickedSig = ''; drillDepth = 0; state = 'filters';
    navigate({ openFilter: 'filter' });
  };
  const scheduleProviderFallback = (ms = 5500) => { if (!provider) { clearTimeout(providerFallbackTimer); providerFallbackTimer = setTimeout(tryNextProvider, ms); } };
  const hasVoiceMenu = () => (filterMeta.get('filter') ?? []).some((x) => /^(Озвучка|Перевод|Voice|Audio|Translate)/i.test(x.title));
  const hasSeasonMenu = () => Boolean(movie.season) && (filterMeta.get('filter') ?? []).some((x) => /^(Сезон|Season)/i.test(x.title));
  const pickEpisodeOrVoice = (audio) => {
    if (movie.episode) {
      const ep = Number(movie.episode);
      const s = Number(movie.season || 1);
      const seRe = new RegExp(`S0?${s}:E0?${ep}(?:0?${ep}|\\b)`, 'i');
      const epRe = new RegExp(`(?:серия|episode|ep\\.?|e)\\s*0?${ep}(?:0?${ep}|\\b)|\\b0?${ep}\\s*(?:серия|episode)\\b`, 'i');
      const matchedEp = audio.find((x) => seRe.test(x.text)) || audio.find((x) => epRe.test(x.text));
      if (matchedEp) return matchedEp;
      const nonZero = audio.find((x) => !/^00\b/.test(cleanVoiceText(x.text)));
      if (nonZero) return nonZero;
    }
    return (
      (requestedVoice && audio.find((x) => x.text.toLowerCase().includes(requestedVoice.toLowerCase()))) ||
      audio.find((x) => /\bdub(?:bing|bed)?\b|дубл(?:яж|ирован|\.|ован)/i.test(cleanVoiceText(x.text))) ||
      audio.find((x) => /\b(?:mvo|licensed|проф|лиценз)/i.test(cleanVoiceText(x.text))) ||
      audio[0]
    );
  };
  const rowSig = (rows) => `${rows.length}:${rows[0]?.text ?? ''}:${rows.at(-1)?.text ?? ''}`;
  const pickVoiceNow = (audio) => {
    if (!audio.length || !['voices', 'current', 'video'].includes(state)) return;
    if (drillDepth === 0 && !movie.episode) recordVoices(audio.map((x) => x.text));
    const selected = pickEpisodeOrVoice(audio);
    const picked = cleanVoiceText(selected.text);
    if (picked && !/^S\d+:E\d+/i.test(picked) && !/^00\b/.test(picked) && (!movie.episode || !voice)) {
      voice = picked;
    }
    if (activeProvider) triedProviders.add(activeProvider.toLowerCase());
    lastClickedSig = rowSig(audio);
    drillDepth++;
    state = 'video';
    scheduleProviderFallback(5500);
    navigate({ pick: selected.i });
  };
  const choose = () => {
    if (state !== 'voices' && state !== 'current') return;
    const audio = lastButtons.filter(isPlayableRow);
    const filter = findFilterButton();
    const voiceBtn = lastButtons.find((x) => /\bfilter--(voice|translate)\b/.test(x.classes ?? ''));
    if (state === 'current' && filter && (targetProvider || (requestedVoice && hasVoiceMenu()) || hasSeasonMenu())) {
      state = 'filters';
      navigate({ openFilter: 'filter' });
      return;
    }
    if (requestedVoice && !voiceFilterApplied && voiceBtn) {
      voiceFilterApplied = true;
      state = 'voice-select';
      navigate({ pick: voiceBtn.i });
      return;
    }
    if (requestedVoice && !voiceFilterApplied && filter && hasVoiceMenu() &&
        !audio.some((x) => x.text.toLowerCase().includes(requestedVoice.toLowerCase()))) {
      state = 'filters';
      navigate({ openFilter: 'filter' });
      return;
    }
    if (audio.length) {
      const exactMatch =
        (requestedVoice && audio.some((x) => x.text.toLowerCase().includes(requestedVoice.toLowerCase()))) ||
        (!requestedVoice && audio.some((x) => /\bdub(?:bing|bed)?\b|дубл(?:яж|ирован|\.|ован)/i.test(cleanVoiceText(x.text))));
      clearTimeout(voiceWaitTimer);
      if (exactMatch || (!requestedVoice && audio.length > 1)) {
        pickVoiceNow(audio);
      } else {
        voiceWaitTimer = setTimeout(() => {
          const latest = lastButtons.filter(isPlayableRow);
          if (requestedVoice && !voiceFilterApplied && filter && hasVoiceMenu() &&
              !latest.some((x) => x.text.toLowerCase().includes(requestedVoice.toLowerCase()))) {
            state = 'filters';
            navigate({ openFilter: 'filter' });
            return;
          }
          pickVoiceNow(latest.length ? latest : audio);
        }, 350);
      }
    } else if (filter) {
      scheduleProviderFallback(5500);
    }
  };

  const openOnline = () => {
    if (state !== 'card') return;
    const online = pickOnlineComponent(discovered);
    if (online) { clearTimeout(openFallbackTimer); state = 'current'; queueMicrotask(() => navigate({ component: online })); }
  };
  const notify = (event, data) => {
    if (state === 'done') return;
    if (event === 'ticket') {
      const aud = typeof data.aud === 'string' ? data.aud.trim().toLowerCase() : '';
      navigate({ id: data.id, value: Object.hasOwn(plugin.tickets ?? {}, aud) ? plugin.tickets[aud] : null });
    } else if (event === 'storage' && typeof data.key === 'string' && data.key.length < 128) {
      if (Object.hasOwn(saved, data.key) || Object.keys(saved).length < 100) {
        try { const enc = JSON.stringify(data.value); if (enc && enc.length <= 16384) saved[data.key] = JSON.parse(enc); } catch {}
      }
    } else if (event === 'event') {
      if (data.event === 'Ошибка API') {
        info.errorCount++;
        if (info.errors.length < 4 && typeof data.detail === 'string') info.errors.push(data.detail.slice(0, 120));
        if (state !== 'card' && state !== 'done') scheduleProviderFallback(1200);
      }
      if (data.event === 'Ответ расширения о входе') {
        info.authorization = data.detail === 'подтверждён';
        if (info.authorization) openOnline();
      }
    } else if (event === 'components') {
      discovered = data.names;
      if (state === 'card' && pickOnlineComponent(discovered)) {
        clearTimeout(openFallbackTimer);
        openFallbackTimer = setTimeout(openOnline, 900);
      }
    } else if (event === 'voices' && Array.isArray(data.items)) {
      recordVoices(data.items);
    } else if (event === 'filter-set' && typeof data.key === 'string' && Array.isArray(data.items)) {
      filterMeta.set(data.key, data.items);
      for (const item of data.items) {
        if (/^(Источник|Source|Провайдер)/i.test(item.title)) {
          if (item.subtitle) { recordProvider(item.subtitle); if (!activeProvider) activeProvider = cleanProviderName(item.subtitle); }
          for (const sub of item.items ?? []) recordProvider(sub.title);
        } else if (/^(Озвучка|Перевод|Voice|Audio|Translate)/i.test(item.title)) {
          if (item.subtitle) voice = cleanVoiceText(item.subtitle);
          recordVoices((item.items ?? []).map((sub) => sub.title));
        }
      }
      if (/^(voice|translate)$/i.test(data.key)) recordVoices(data.items.map((x) => x.title));
      if (state === 'voices' || state === 'current') queueMicrotask(choose);
    } else if (event === 'offers') {
      info.offers = data.items.length;
      for (const item of data.items) recordProvider(item.title);
      if (!provider && !targetProvider && preferredProviders.length && knownProviders.size) {
        const best = pickNextUntried(knownProviders);
        if (best && rankIndex(best) < 999) targetProvider = best;
      }
      if (state === 'card' && info.offers && (!provider || data.items.some((x) => x.title.toLowerCase().includes(provider.toLowerCase())))) openOnline();
    } else if (event === 'buttons') {
      lastButtons = data.values;
      if (['current', 'voices'].includes(state)) queueMicrotask(choose);
      else if (state === 'video' && drillDepth < 3) {
        const rows = lastButtons.filter(isPlayableRow);
        if (rows.length && rowSig(rows) !== lastClickedSig) {
          clearTimeout(voiceWaitTimer);
          voiceWaitTimer = setTimeout(() => {
            const latest = lastButtons.filter(isPlayableRow);
            if (state === 'video' && latest.length && rowSig(latest) !== lastClickedSig) pickVoiceNow(latest);
          }, 300);
        }
      }
    } else if (event === 'options' && state === 'filters') {
      const srcOpt = data.items.find((x) => /^(Источник|Source|Провайдер)(?:\s*·|\s|$)/i.test(x.title));
      const voiceOpt = data.items.find((x) => /^(Озвучка|Перевод|Voice|Audio|Translate)(?:\s*·|\s|$)/i.test(x.title));
      const seasonOpt = movie.season ? data.items.find((x) => /^(Сезон|Season)(?:\s*·|\s|$)/i.test(x.title)) : null;
      if (srcOpt?.subtitle) { recordProvider(srcOpt.subtitle); if (!activeProvider) activeProvider = cleanProviderName(srcOpt.subtitle); }
      if (targetProvider && srcOpt && !`${srcOpt.title} ${srcOpt.subtitle ?? ''}`.toLowerCase().includes(targetProvider.toLowerCase())) {
        state = 'providers'; queueMicrotask(() => navigate({ selectPick: srcOpt.index }));
      } else if (seasonOpt && !seasonFilterApplied && !new RegExp(`\\b${movie.season}\\b`).test(String(seasonOpt.subtitle ?? ''))) {
        seasonFilterApplied = true; state = 'season-select'; queueMicrotask(() => navigate({ selectPick: seasonOpt.index }));
      } else if (requestedVoice && voiceOpt && !voiceFilterApplied && !`${voiceOpt.title} ${voiceOpt.subtitle ?? ''}`.toLowerCase().includes(requestedVoice.toLowerCase())) {
        voiceFilterApplied = true; state = 'voice-select'; queueMicrotask(() => navigate({ selectPick: voiceOpt.index }));
      } else { if (voiceOpt) voiceFilterApplied = true; state = 'voices'; queueMicrotask(choose); }
    } else if (event === 'options' && state === 'providers') {
      for (const item of data.items) recordProvider(item.title);
      const picked = data.items.find((x) => x.title.toLowerCase().includes(targetProvider.toLowerCase()));
      if (picked) {
        activeProvider = cleanProviderName(picked.title) || targetProvider;
        triedProviders.add(activeProvider.toLowerCase());
        knownVoices = []; voice = ''; lastButtons = []; filterMeta.clear();
        lastClickedSig = ''; drillDepth = 0; state = 'voices'; scheduleProviderFallback(7000);
        queueMicrotask(() => navigate({ selectPick: picked.index }));
      } else { state = 'voices'; queueMicrotask(choose); }
    } else if (event === 'options' && state === 'season-select') {
      const picked = data.items.find((x) => new RegExp(`\\b${movie.season}\\b`).test(x.title));
      if (picked) { lastButtons = []; lastClickedSig = ''; drillDepth = 0; state = 'voices'; queueMicrotask(() => navigate({ selectPick: picked.index })); }
      else { state = 'voices'; queueMicrotask(choose); }
    } else if (event === 'options' && state === 'voice-select') {
      recordVoices(data.items.map((x) => x.title));
      const picked = data.items.find((x) => x.title.toLowerCase().includes(requestedVoice.toLowerCase())) ||
        data.items.find((x) => /^оригинал|^original/i.test(cleanVoiceText(x.title)));
      if (picked) { voice = cleanVoiceText(picked.title); lastButtons = []; lastClickedSig = ''; drillDepth = 0; state = 'voices'; queueMicrotask(() => navigate({ selectPick: picked.index })); }
      else { state = 'voices'; queueMicrotask(choose); }
    } else if (event === 'player-item') {
      const result = streams(data.item, activeProvider || data.provider, voice, knownVoices);
      if (result.length) end(result);
    } else if (event === 'video-reply' && state === 'video') {
      fallback = streams(data.data, activeProvider, voice, knownVoices);
      if (fallback.length) choiceTimer ??= setTimeout(() => end(fallback), 650);
    }
  };

  try {
    const source = new URL(plugin.url);
    const email = config.account?.email ?? '';
    if (email) source.searchParams.set('email', Buffer.from(email).toString('base64'));
    source.searchParams.set('logged', String(Boolean(email)));
    source.searchParams.set('origin', Buffer.from('yuzuos').toString('base64'));
    const response = await win.fetch(source.href, { signal: AbortSignal.timeout(9000) });
    if (!response.ok) throw new Error('Plugin request failed');
    const code = await response.text();
    if (/^\s*<(?:!doctype|html)\b/i.test(code)) throw new Error('Plugin returned HTML');
    win.eval(support);
    const createLampa = win.eval(adapter + '\ncreateLampa;');
    const resolved = new Promise((resolve) => { finish = resolve; });
    const deadline = setTimeout(() => end(fallback), config.durationMs ?? 36000);
    try {
      const boot = createLampa({ src: source.href, original: plugin.original, storage: saved, movie }, notify);
      win.eval(code);
      boot();
      info.sources = await resolved;
    } finally {
      clearTimeout(deadline);
    }
    return info;
  } finally {
    clearTimeout(choiceTimer); clearTimeout(voiceWaitTimer); clearTimeout(openFallbackTimer); clearTimeout(providerFallbackTimer);
    await win.happyDOM.close();
  }
}

const settled = await Promise.allSettled(input.plugins.map((plugin) => emulate(plugin, input)));
const loaded = settled.flatMap((e) => (e.status === 'fulfilled' ? [e.value] : []));
const offers = loaded.flatMap((r) => (r.offers === null ? [] : [r.offers]));
const auth = loaded.flatMap((r) => (r.authorization === null ? [] : [r.authorization]));
function sanitizeStorage(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const clean = Object.create(null);
  let total = 2;
  for (const [key, value] of Object.entries(obj)) {
    if (typeof key !== 'string' || key.length >= 128 || /^online_choice_/.test(key)) continue;
    try {
      const enc = JSON.stringify(value);
      if (!enc || enc.length > 16384 || total + key.length + enc.length + 4 > 120 * 1024) continue;
      clean[key] = JSON.parse(enc);
      total += key.length + enc.length + 4;
    } catch {}
  }
  return clean;
}
write({
  kind: 'result',
  loaded: loaded.length,
  sources: loaded.flatMap((r) => r.sources).slice(0, 100),
  providers: [...new Set(loaded.flatMap((r) => r.providers))].slice(0, 24),
  storage: settled.map((r) => (r.status === 'fulfilled' ? sanitizeStorage(r.value.storage) : null)),
  offers: offers.length ? offers.reduce((sum, c) => sum + c, 0) : null,
  authorization: auth.includes(false) ? false : auth.includes(true) ? true : null,
  errorCount: settled.length - loaded.length + loaded.reduce((sum, item) => sum + item.errorCount, 0),
  errors: loaded.flatMap((item) => item.errors).slice(0, 6),
});
process.stdout.write('', () => process.exit(0));
