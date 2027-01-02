/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/**
 * Clean-room headless `LampaPluginRuntime` sandbox worker.
 *
 * Reads a JSON request from stdin:
 *   { plugins: { url, original, tickets }[], movie, account: { email } }
 *
 * Evaluates each user-configured Lampa plugin JS inside a separate Node `vm` context providing
 * a lightweight `window.Lampa` compatibility shim (`Lampa.Plugin`, `Lampa.Component`,
 * `Lampa.Reguest`, `Lampa.Storage`, `Lampa.Account`, `Lampa.Listener`, `Lampa.Player`,
 * `Lampa.Template`, `Lampa.Manifest`, `Lampa.Noty`, `Lampa.Arrays`, `Lampa.Utils`) — zero Lampa
 * DOM or TV UI is ever rendered. Extracts structured servers/balancers, voiceovers/dubs,
 * qualities/stream URLs, and subtitles and emits `{ sources: [...] }` to stdout.
 */

import vm from 'node:vm';

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

function createHeadlessElement(tag = 'div', hooks) {
  const el = {
    tagName: tag.toUpperCase(),
    childNodes: [],
    attrs: new Map(),
    dataMap: new Map(),
    classes: new Set(),
    listeners: new Map(),
    textContent: '',
    innerHTML: '',
    addClass(c) {
      for (const part of String(c ?? '').split(/\s+/)) if (part) el.classes.add(part);
      return el;
    },
    removeClass(c) {
      for (const part of String(c ?? '').split(/\s+/)) if (part) el.classes.delete(part);
      return el;
    },
    toggleClass(c, force) {
      for (const part of String(c ?? '').split(/\s+/)) {
        if (!part) continue;
        if (force === undefined ? !el.classes.has(part) : force) el.classes.add(part);
        else el.classes.delete(part);
      }
      return el;
    },
    hasClass(c) {
      return el.classes.has(String(c));
    },
    attr(k, v) {
      if (v === undefined) return el.attrs.get(k);
      el.attrs.set(k, v);
      return el;
    },
    prop(k, v) {
      if (v === undefined) return el[k];
      el[k] = v;
      return el;
    },
    css(k, v) {
      if (!el.style) el.style = new Map();
      if (typeof k === 'object' && k) {
        for (const [key, value] of Object.entries(k)) el.style.set(key, value);
      } else if (v === undefined) {
        return el.style.get(k);
      } else {
        el.style.set(k, v);
      }
      return el;
    },
    val(v) {
      if (v === undefined) return el.value ?? '';
      el.value = v;
      return el;
    },
    height(v) {
      if (v === undefined) return el.heightValue ?? 0;
      el.heightValue = Number(v) || 0;
      return el;
    },
    width(v) {
      if (v === undefined) return el.widthValue ?? 0;
      el.widthValue = Number(v) || 0;
      return el;
    },
    scrollTop(v) {
      if (v === undefined) return el.scrollPosition ?? 0;
      el.scrollPosition = Number(v) || 0;
      return el;
    },
    show() {
      el.hidden = false;
      return el;
    },
    hide() {
      el.hidden = true;
      return el;
    },
    data(k, v) {
      if (v === undefined) return el.dataMap.get(k);
      el.dataMap.set(k, v);
      return el;
    },
    text(v) {
      if (v === undefined) return el.textContent;
      el.textContent = String(v);
      return el;
    },
    html(v) {
      if (v === undefined) return el.innerHTML;
      el.innerHTML = String(v);
      return el;
    },
    append(child) {
      if (child) {
        el.childNodes.push(child);
        if (typeof child === 'object') child.parentNode = el;
      }
      return el;
    },
    appendTo(parent) {
      parent?.append?.(el);
      return el;
    },
    prepend(child) {
      if (child) {
        el.childNodes.unshift(child);
        if (typeof child === 'object') child.parentNode = el;
      }
      return el;
    },
    find() {
      return createHeadlessElement('div', hooks);
    },
    on(event, fn) {
      const list = el.listeners.get(event) ?? [];
      list.push(fn);
      el.listeners.set(event, list);
      return el;
    },
    trigger(event, payload) {
      for (const fn of el.listeners.get(event) ?? []) {
        try {
          fn(payload);
        } catch (error) {
          hooks.recordIssue?.(error);
        }
      }
      return el;
    },
    empty() {
      el.childNodes.length = 0;
      return el;
    },
    remove() {
      return el;
    },
    eq() {
      return el;
    },
    first() {
      return el;
    },
    parent() {
      return el.parentNode ?? createHeadlessElement('div', hooks);
    },
    children() {
      const result = [...el.childNodes];
      result.eq = (index) => result[index] ?? createHeadlessElement('div', hooks);
      result.toArray = () => [...result];
      result.each = (fn) => { result.forEach((node, index) => fn?.call(node, index, node)); return result; };
      return result;
    },
    toArray() {
      return [el];
    },
    each(fn) {
      fn?.call(el, 0, el);
      return el;
    },
    after(child) {
      const parent = el.parentNode;
      if (parent?.childNodes) {
        const index = parent.childNodes.indexOf(el);
        parent.childNodes.splice(index + 1, 0, child);
        if (typeof child === 'object') child.parentNode = parent;
      }
      return el;
    },
    before(child) {
      const parent = el.parentNode;
      if (parent?.childNodes) {
        const index = parent.childNodes.indexOf(el);
        parent.childNodes.splice(Math.max(0, index), 0, child);
        if (typeof child === 'object') child.parentNode = parent;
      }
      return el;
    },
    get(index) {
      return index === undefined ? [el] : index === 0 ? el : undefined;
    },
    length: 1,
  };
  el[0] = el;
  return el;
}

function createRuntime(input) {
  const collected = [];
  const seenUrls = new Set();
  const pendingPromises = [];
  const stats = { authorization: null, offers: null, errorCount: 0 };
  const components = new Map();
  const listeners = new Map();
  const pluginEntries = (input.plugins ?? []).map((url) => ({ url, status: 1 }));
  const storage = new Map([
    ['account', { email: input.account?.email ?? '', profile: {} }],
    ['account_email', input.account?.email ?? ''],
    ['account_use', true],
    ['source', 'cub'],
    ['language', 'ru'],
    ['tmdb_lang', 'ru'],
  ]);
  const templates = new Map();
  const settingEntries = new Map();
  const paramValues = { player: {} };
  const contentRows = new Set();
  const recordIssue = () => {
    stats.errorCount++;
  };

  const pushSource = (raw, fallbackLabel = 'Lampa Plugin') => {
    if (!raw || typeof raw !== 'object') return;
    const qualityMap = raw.quality && typeof raw.quality === 'object' ? raw.quality : null;
    const baseSubs = Array.isArray(raw.subtitles)
      ? raw.subtitles
          .filter((s) => s && typeof s.url === 'string')
          .map((s) => ({
            label: String(s.label ?? s.title ?? 'Subtitles'),
            language: String(s.lang ?? s.language ?? 'und'),
            url: String(s.url),
          }))
      : [];
    const baseDubs = Array.isArray(raw.dubs)
      ? raw.dubs
      : Array.isArray(raw.voices)
        ? raw.voices.map((v, i) => ({
            id: `v-${i}`,
            label: String(v.title ?? v.name ?? v),
            language: String(v.lang ?? 'und'),
            dub: String(v.title ?? v.name ?? v),
            url: typeof v.url === 'string' ? v.url : undefined,
          }))
        : [];

    const registerOne = (url, quality) => {
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
      if (seenUrls.has(url) || collected.length >= 100) return;
      seenUrls.add(url);
      collected.push({
        label: String(raw.title ?? raw.balancer ?? raw.server ?? fallbackLabel),
        balancer: String(raw.balancer ?? raw.server ?? raw.provider ?? fallbackLabel),
        server: String(raw.server ?? raw.balancer ?? fallbackLabel),
        quality: String(
          quality || (/2160|4k/i.test(url) ? '4K' : /1080/i.test(url) ? '1080p' : '720p'),
        ),
        hdr: Boolean(raw.hdr || /\b(?:hdr\d*|dolby vision)\b/i.test(`${quality ?? ''} ${raw.title ?? ''}`)),
        detail: typeof raw.detail === 'string' ? raw.detail : undefined,
        url,
        dubs: baseDubs,
        subtitles: baseSubs,
      });
    };

    if (qualityMap) {
      for (const [qLabel, qUrl] of Object.entries(qualityMap)) {
        registerOne(qUrl, qLabel);
      }
    }
    const link = typeof raw.url === 'string' ? raw.url : typeof raw.link === 'string' ? raw.link : '';
    const qualityNames = Array.isArray(raw.qualityes)
      ? raw.qualityes.map((quality) => String(quality))
      : typeof raw.qualityes === 'string'
        ? raw.qualityes.split(/[,|]/).map((quality) => quality.trim()).filter(Boolean)
        : [];
    if (link && qualityNames.length) {
      for (const quality of qualityNames) {
        const variant = /%s\.mp4/i.test(link)
          ? link.replace(/%s(\.mp4)/i, `${quality}$1`)
          : link.replace(/\[[\d,]*\](\.mp4)/i, `${quality}$1`);
        registerOne(variant, `${quality}p`);
      }
    } else if (link) {
      registerOne(
        link,
        raw.quality_label ?? (typeof raw.quality === 'string' ? raw.quality : ''),
      );
    }
  };

  const hooks = {
    recordIssue,
  };

  const emit = (channel, name, payload) => {
    for (const fn of listeners.get(`${channel}:${name}`) ?? []) {
      try {
        const result = fn(payload);
        if (result && typeof result.then === 'function') {
          pendingPromises.push(Promise.resolve(result).catch(recordIssue));
        }
      } catch (error) {
        recordIssue(error);
      }
    }
  };

  const follow = (channel, name, fn) => {
    const key = `${channel}:${name}`;
    const list = listeners.get(key) ?? [];
    list.push(fn);
    listeners.set(key, list);
  };

  const eventListener = (channel) => ({
    follow: (name, fn) => follow(channel, name, fn),
    send: (name, payload) => emit(channel, name, payload),
    remove: () => {},
  });

  class Scroll {
    constructor(options = {}) {
      this.options = options;
      this.frame = createHeadlessElement('div', hooks).addClass('scroll');
      this.content = createHeadlessElement('div', hooks).addClass('scroll__body');
      this.frame.append(this.content);
    }
    params() { return this.options; }
    render(raw = false) { return raw ? this.frame : this.frame; }
    body(raw = false) { return raw ? this.content : this.content; }
    append(nodes) { this.content.append(nodes); }
    prepend(nodes) { this.content.prepend(nodes); }
    clear() { this.content.empty(); }
    destroy() { this.frame.remove(); }
    reset() { this.frame.scrollTop(0); }
    update() {}
    height(offset = 0) { this.frame.height(Math.max(0, 800 - Number(offset || 0))); }
    minus(offset = 0) { this.height(offset); }
    position() { return this.frame.scrollTop(); }
  }

  class Explorer {
    constructor(options = {}) {
      this.options = options;
      this.params = options.params ?? {};
      this.listener = eventListener('explorer');
      this.html = createHeadlessElement('div', hooks).addClass('explorer');
      this.left = createHeadlessElement('div', hooks).addClass('explorer__left');
      this.head = createHeadlessElement('div', hooks).addClass('explorer__files-head');
      this.files = createHeadlessElement('div', hooks).addClass('explorer__files-body');
      this.scroll = new Scroll();
      this.left.append(this.scroll.render());
      this.html.append(this.left).append(this.head).append(this.files);
    }
    appendFiles(node) { this.files.append(node); }
    appendLeft(node) { this.scroll.append(node); }
    appendHead(node) { this.head.append(node); }
    clearFiles() { this.files.empty(); }
    clearHead() { this.head.empty(); }
    clearLeft() { this.scroll.clear(); }
    render() { return this.html; }
    on(name, fn) { this.listener.follow(name, fn); }
    emit(name, payload) { this.listener.send(name, payload); }
    toggle() { this.emit('toggle'); }
    destroy() { this.scroll.destroy(); this.html.remove(); }
  }

  class Filter {
    constructor() {
      this.options = new Map();
      this.listener = eventListener('filter');
      this.html = createHeadlessElement('div', hooks).addClass('filter');
    }
    render() { return this.html; }
    append(node) { this.html.append(node); }
    set(key, items) { this.options.set(key, items); this.listener.send('change', { key, items }); }
    get(key) { return this.options.get(key); }
    chosen(key, values) {
      this.html.find(`.filter--${key}`).text(Array.isArray(values) ? values.join(', ') : values);
    }
    show(title, type) { Lampa.Select.show({ title, items: this.get(type) }); }
    toggle() { this.listener.send('toggle'); }
    destroy() { this.html.remove(); }
  }

  class ReguestShim {
    timeout() {}
    clear() {}
    errorDecode(error) {
      return `HTTP ${Number(error?.status ?? 0)}`;
    }
    errorCode(error) {
      return Number(error?.status ?? 0);
    }
    silent(url, ok, err, post, params) {
      return this.native(url, ok, err, post, params);
    }
    native(url, ok, err, post, params = {}) {
      const p = (async () => {
        try {
          const headers = {
            Origin: 'null',
            'User-Agent':
              'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept:
              params.dataType === 'text'
                ? 'text/plain, */*; q=0.01'
                : 'application/json, text/javascript, */*; q=0.01',
            ...params.headers,
          };
          let body;
          if (post !== undefined && post !== false) {
            if (typeof post === 'string') {
              body = post;
            } else if (post && typeof post === 'object') {
              const form = new URLSearchParams();
              for (const [key, value] of Object.entries(post)) {
                if (value === undefined || value === null) continue;
                form.set(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
              }
              body = form.toString();
              if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
                headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
              }
            }
          }
          const res = await fetch(new URL(url, input.plugins[0]), {
            method: post ? 'POST' : 'GET',
            headers,
            body,
            signal: AbortSignal.timeout(7500),
          });
          if (!res.ok) {
            stats.errorCount++;
            err?.({ status: res.status });
            return;
          }
          const text = await res.text();
          let data = text;
          try {
            data = JSON.parse(text);
          } catch {
            // Plain text/HTML/M3U8 response
          }
          const auth = data?.data?.auth;
          if ([true, 1, '1', 'true'].includes(auth)) stats.authorization = true;
          else if ([false, 0, '0', 'false'].includes(auth)) stats.authorization = false;
          const offers = data?.online ?? data?.data?.online;
          if (Array.isArray(offers)) stats.offers = Math.max(stats.offers ?? 0, offers.length);
          ok?.(data);
        } catch (e) {
          recordIssue(e);
          err?.(e);
        }
      })();
      pendingPromises.push(p);
    }
  }

  const activeActivity = {
    render: () => createHeadlessElement('div', hooks),
    loader: () => {},
    toggle: () => {},
  };
  const Lampa = {
    Manifest: {
      app_version: '3.5.8',
      app_digital: 358,
      cub_domain: 'cub.best',
      origin: 'yuzuos',
      plugins: pluginEntries,
    },
    Scroll,
    Explorer,
    Filter,
    Storage: {
      get: (key, fallback = '') => (storage.has(key) ? storage.get(key) : fallback),
      set: (key, val) => storage.set(key, val),
      field: (key) => storage.get(key) ?? '',
      value: (key) => storage.get(key) ?? '',
      cache: (key, _limit, fallback) => storage.get(key) ?? fallback,
      sync: (key, type) => { if (!storage.has(key)) storage.set(key, type === 'object' ? {} : []); },
      clean: (key) => storage.set(key, Array.isArray(storage.get(key)) ? [] : {}),
      listener: eventListener('storage'),
    },
    Account: {
      logged: () => Boolean(input.account?.email),
      working: () => Boolean(input.account?.email),
      user: () => ({ email: input.account?.email ?? '', profile: {} }),
      Permit: {
        account: { email: input.account?.email ?? '', profile: {} },
        access: Boolean(input.account?.email),
        use: Boolean(input.account?.email),
        sync: Boolean(input.account?.email),
      },
      hasPremium: () => false,
      pluginToken: (audience) => {
        const aud = typeof audience === 'string' ? audience.trim().toLowerCase() : '';
        if (!/^(?:[a-z0-9-]+\.)+[a-z]{2,63}$/.test(aud)) {
          return Promise.reject(new Error('Invalid plugin audience'));
        }
        const grants = input.account?.tickets ?? {};
        if (!Object.hasOwn(grants, aud)) return Promise.reject(new Error('No integration grant'));
        return Promise.resolve(grants[aud]);
      },
      Api: { plugins: (callback) => callback?.(pluginEntries) },
    },
    Plugins: { get: () => pluginEntries.slice() },
    Listener: {
      follow: (name, fn) => follow('app', name, fn),
      send: (name, payload) => emit('app', name, payload),
    },
    Keypad: { listener: eventListener('keypad') },
    Controller: {
      listener: eventListener('controller'),
      add: () => {},
      enable: () => {},
      collectionSet: () => {},
      collectionFocus: () => {},
      enabled: () => true,
      own: () => createHeadlessElement('div', hooks),
      toggle: () => {},
    },
    Plugin: {
      register: (meta, resolver) => {
        if (typeof resolver === 'function') {
          pendingPromises.push(
            Promise.resolve(resolver(input.movie)).then((res) => {
              if (Array.isArray(res)) {
                for (const item of res) pushSource(item, meta?.name ?? 'Lampa Plugin');
              } else {
                pushSource(res, meta?.name ?? 'Lampa Plugin');
              }
            }),
          );
        }
      },
    },
    Component: {
      add: (name, factory) => components.set(name, factory),
      get: (name) => components.get(name),
    },
    Api: { sources: {} },
    Platform: {
      is: (platform) => platform === 'browser',
      tv: () => false,
      get: () => 'browser',
      screen: () => ({ width: 1280, height: 800 }),
    },
    Background: { immediately: () => {} },
    Lang: {
      codes: () => ['ru', 'en', 'uk'],
      add: () => {},
      translate: (key) => String(key ?? ''),
    },
    Reguest: ReguestShim,
    Player: {
      listener: eventListener('player'),
      opened: () => false,
      play: (item) => pushSource(item, 'Lampa Player'),
      playlist: (list) => {
        if (Array.isArray(list)) for (const item of list) pushSource(item, 'Lampa Playlist');
      },
      callback: () => {},
    },
    PlayerVideo: { listener: eventListener('player-video') },
    PlayerPlaylist: { listener: eventListener('player-playlist'), get: () => [] },
    Timeline: {
      view: (hash) => ({ hash: String(hash ?? ''), ...(storage.get(`timeline_${hash}`) ?? {}) }),
      update: () => {},
      render: (data) => createHeadlessElement('progress', hooks).attr('value', data?.percent ?? 0).attr('max', 100),
    },
    Notice: {
      listener: eventListener('notice'),
      classes: {},
      addClass: (key, Class) => { Lampa.Notice.classes[key] = Class; },
      pushNotice: () => {},
    },
    Select: {
      listener: eventListener('select'),
      show: () => {},
      hide: () => {},
    },
    Loading: { start: () => {}, stop: () => {} },
    Settings: {
      listener: eventListener('settings'),
      main: () => ({ render: () => createHeadlessElement('div', hooks) }),
      update: () => {},
    },
    SettingsApi: {
      addComponent: (entry) => settingEntries.set(entry.component, entry),
      addParam: (entry) => settingEntries.set(entry.param?.name, entry),
      getParam: (key) => settingEntries.get(key) ?? {},
    },
    Params: {
      values: paramValues,
      select: (key, choices, fallback) => {
        paramValues[key] = choices;
        storage.set(`param:${key}`, fallback);
      },
      trigger: (key, value) => {
        paramValues[key] = { true: 'Yes', false: 'No' };
        storage.set(`param:${key}`, value);
      },
    },
    Menu: {
      addButton: () => {},
    },
    ContentRows: {
      add: (row) => contentRows.add(row),
      remove: (row) => contentRows.delete(row),
      call: (screen, params, lines) => {
        for (const row of contentRows) {
          if (!row.screen || row.screen === screen) lines.splice(row.index ?? 0, 0, () => row.call(params));
        }
      },
    },
    Template: {
      add: (name, html) => templates.set(name, html),
      get: (name) => createHeadlessElement(name, hooks),
      js: (name) => createHeadlessElement(name, hooks),
    },
    Activity: {
      push: (params) => {
        const factory = components.get(params?.component);
        if (typeof factory !== 'function') return;
        try {
          const inst = new factory(params);
          inst.activity = activeActivity;
          for (const lifecycle of ['create', 'start']) {
            const result = inst?.[lifecycle]?.();
            if (result && typeof result.then === 'function') {
              pendingPromises.push(Promise.resolve(result).catch(recordIssue));
            }
          }
        } catch (error) {
          recordIssue(error);
        }
      },
      active: () => ({
        card: input.movie,
        movie: input.movie,
        activity: activeActivity,
      }),
    },
    Noty: { show: () => {} },
    Arrays: {
      isObject: (value) => typeof value === 'object' && value !== null && !Array.isArray(value),
      getValues: (value) => Object.values(value ?? {}),
      remove: (array, value) => {
        const index = array?.indexOf?.(value) ?? -1;
        if (index >= 0) array.splice(index, 1);
      },
      isArray: Array.isArray,
      getKeys: (value) => Object.keys(value ?? {}),
      clone: (v) => JSON.parse(JSON.stringify(v ?? null)),
      extend: (a, b) => Object.assign(a ?? {}, b ?? {}),
    },
    Utils: {
      dcma: () => false,
      isPWA: () => false,
      secondsToTime: (seconds) => {
        const value = Math.max(0, Math.floor(Number(seconds) || 0));
        const hours = Math.floor(value / 3600);
        const minutes = Math.floor((value % 3600) / 60);
        const remainder = value % 60;
        return [hours, minutes, remainder].map((part) => String(part).padStart(2, '0')).join(':');
      },
      addUrlComponent: (url, component) => {
        const target = String(url);
        const value = String(component);
        if (!value) return target;
        const hashIndex = target.indexOf('#');
        const base = hashIndex < 0 ? target : target.slice(0, hashIndex);
        const hash = hashIndex < 0 ? '' : target.slice(hashIndex);
        return `${base}${base.includes('?') ? '&' : '?'}${value}${hash}`;
      },
      hash: (input) => {
        const value = String(input ?? '');
        let hash = 0;
        for (let i = 0; i < value.length; i += 1) {
          hash = (Math.imul(hash, 31) + value.charCodeAt(i)) | 0;
        }
        return value ? String(Math.abs(hash)) : 0;
      },
      addSource: (item) => pushSource(item),
      cardImgBackgroundBlur: () => '',
      uid: (length = 8) => {
        const value = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
        return value.slice(0, Math.max(1, Math.min(32, Number(length) || 8)));
      },
    },
    Base64: {
      encode: (value) => {
        const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        const bytes = unescape(encodeURIComponent(String(value)));
        let out = '';
        for (let i = 0; i < bytes.length; i += 3) {
          const a = bytes.charCodeAt(i);
          const b = i + 1 < bytes.length ? bytes.charCodeAt(i + 1) : 0;
          const c = i + 2 < bytes.length ? bytes.charCodeAt(i + 2) : 0;
          out += alphabet[a >> 2];
          out += alphabet[((a & 3) << 4) | (b >> 4)];
          out += i + 1 < bytes.length ? alphabet[((b & 15) << 2) | (c >> 6)] : '=';
          out += i + 2 < bytes.length ? alphabet[c & 63] : '=';
        }
        return out;
      },
      decode: (value) => decodeURIComponent(escape(atob(String(value)))),
    },
  };

  const jqueryShim = (arg) => {
    if (typeof arg === 'function') {
      arg();
      return createHeadlessElement('document', hooks);
    }
    return createHeadlessElement('div', hooks);
  };
  jqueryShim.fn = {};

  const documentEvents = new Map();
  const fakeDocument = {
    body: createHeadlessElement('body', hooks),
    head: createHeadlessElement('head', hooks),
    documentElement: createHeadlessElement('html', hooks),
    createElement: (tag) => createHeadlessElement(tag, hooks),
    createTextNode: (text) => ({ textContent: String(text) }),
    getElementById: () => createHeadlessElement('div', hooks),
    querySelector: () => createHeadlessElement('div', hooks),
    querySelectorAll: () => [],
    addEventListener: (name, fn) => {
      const entries = documentEvents.get(name) ?? [];
      entries.push(fn);
      documentEvents.set(name, entries);
    },
    removeEventListener: (name, fn) => {
      documentEvents.set(name, (documentEvents.get(name) ?? []).filter((entry) => entry !== fn));
    },
  };
  fakeDocument.head.appendChild = fakeDocument.head.append;
  fakeDocument.body.appendChild = fakeDocument.body.append;
  const windowEvents = new Map();

  const sandbox = {
    window: null,
    self: null,
    globalThis: null,
    Lampa,
    document: fakeDocument,
    addEventListener: (name, fn) => {
      const entries = windowEvents.get(name) ?? [];
      entries.push(fn);
      windowEvents.set(name, entries);
    },
    removeEventListener: (name, fn) => {
      windowEvents.set(name, (windowEvents.get(name) ?? []).filter((entry) => entry !== fn));
    },
    $: jqueryShim,
    jQuery: jqueryShim,
    console: { log: () => {}, warn: () => {}, error: () => {} },
    fetch,
    WebSocket: globalThis.WebSocket,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    setInterval: (callback, milliseconds, ...args) => {
      const timer = setInterval(callback, milliseconds, ...args);
      timer.unref?.();
      return timer;
    },
    clearInterval,
    Promise,
    navigator: { userAgent: 'YuzuOS Cinema', platform: 'Linux x86_64' },
    appready: false,
    lampa_settings: { account_use: true, plugins: true },
    location: (() => {
      const parsed = new URL(input.plugins?.[0] ?? 'https://localhost/');
      return { protocol: parsed.protocol, origin: 'null', href: parsed.href, hostname: parsed.hostname };
    })(),
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;

  return {
    ctx: vm.createContext(sandbox),
    Lampa,
    components,
    hooks,
    pendingPromises,
    emit,
    collected,
    stats,
    recordIssue,
  };
}

async function fetchPluginSource(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
        Accept: '*/*',
      },
      redirect: 'error',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    if (/^\s*<(?:!doctype|html)\b/i.test(text)) {
      throw new Error('Plugin endpoint returned HTML instead of JavaScript');
    }
    return text;
  } finally {
    clearTimeout(timer);
  }
}

async function drain(runtime) {
  while (runtime.pendingPromises.length > 0) {
    await Promise.allSettled(runtime.pendingPromises.splice(0));
  }
}

async function resolvePlugin(plugin, input) {
  const url = new URL(plugin.url);
  if (url.protocol !== 'https:') throw new Error('Expected HTTPS');
  const email = input.account?.email ?? '';
  if (email) url.searchParams.set('email', Buffer.from(email).toString('base64'));
  url.searchParams.set('logged', String(Boolean(email)));
  url.searchParams.set('origin', Buffer.from('yuzuos').toString('base64'));
  const runtime = createRuntime({
    plugins: [plugin.original],
    movie: structuredClone(input.movie),
    account: { email, tickets: plugin.tickets },
  });
  const code = await fetchPluginSource(url);
  const script = new vm.Script(code, { filename: 'lampa-extension.js' });
  script.runInContext(runtime.ctx, { timeout: 3000 });
  runtime.ctx.appready = true;
  runtime.emit('app', 'ready', { type: 'ready' });
  await drain(runtime);

  const rootEl = createHeadlessElement('div', runtime.hooks);
  const movie = runtime.Lampa.Activity.active().movie;
  const full = {
    type: 'complite',
    body: rootEl,
    props: { movie },
    data: { movie },
    object: {
      activity: {
        render: () => rootEl,
        loader: () => {},
      },
      card: movie,
      movie,
    },
  };
  runtime.emit('app', 'full', full);
  await drain(runtime);
  return runtime;
}

async function main() {
  const input = JSON.parse(await readStdin());
  const results = await Promise.allSettled(input.plugins.map((plugin) => resolvePlugin(plugin, input)));
  const loaded = results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []);
  const knownOffers = loaded.flatMap(({ stats }) => stats.offers === null ? [] : [stats.offers]);
  const observedAuth = loaded.map(({ stats }) => stats.authorization);
  const authorization = observedAuth.includes(false) ? false : observedAuth.includes(true) ? true : null;
  process.stdout.write(
    `${JSON.stringify({
      sources: loaded.flatMap((runtime) => runtime.collected).slice(0, 100),
      loaded: loaded.length,
      offers: knownOffers.length ? knownOffers.reduce((total, count) => total + count, 0) : null,
      authorization,
      errorCount: results.length - loaded.length + loaded.reduce((total, runtime) => total + runtime.stats.errorCount, 0),
    })}\n`,
    () => process.exit(0),
  );
}

main().catch(() => {
  process.stderr.write('Lampa worker failed\n');
  process.exit(1);
});
