/* SPDX-License-Identifier: Apache-2.0. */
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { IDENTITY_FILE, readIconSources, readIdentity } from '../config/load.js';
import { buildIcons } from '../icon/build.js';
import { WEB_ICON_SIZES, webHead, webIconPath, webManifest } from '../platform/web.js';

const TYPES: Readonly<Record<string, string>> = {
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

/**
 * Gives a Vite app its identity from `kgx.json`: the page title and meta tags, `favicon.ico`,
 * touch and manifest icons, and `manifest.webmanifest` with file handlers. Served in dev and
 * emitted on build; editing `kgx.json` or the icon reloads.
 */
export function kgxIdentity(options: { readonly project?: string } = {}): Plugin {
  let root = process.cwd();
  let base = '/';
  let loaded: Promise<{ head: string; files: Map<string, string | Uint8Array> }> | undefined;
  const project = () => resolve(root, options.project ?? '.');
  // kgx.json, package.json and the icon files it names; a change to any of them reloads.
  const watched = new Set<string>();
  const load = () =>
    (loaded ??= (async () => {
      const dir = project();
      watched.clear();
      for (const file of [IDENTITY_FILE, 'package.json']) watched.add(join(dir, file));
      const identity = await readIdentity(dir);
      const { png, ico, icns, linux } = identity.icon;
      for (const file of [png, ico, icns, ...Object.values(linux ?? {})]) {
        if (file) watched.add(join(dir, file));
      }
      const icons = buildIcons(await readIconSources(dir, identity));
      const files = new Map<string, string | Uint8Array>([
        ['favicon.ico', icons.favicon],
        ['manifest.webmanifest', webManifest(identity)],
        ...WEB_ICON_SIZES.map((size) => [webIconPath(size), icons.png(size)] as const),
      ]);
      return { head: webHead(identity, base), files };
    })());

  return {
    name: 'kgx-identity',
    configResolved(config) {
      root = config.root;
      base = config.base;
    },
    async buildStart() {
      await load();
      for (const file of watched) this.addWatchFile(file);
    },
    // After Vite's own pass, which would otherwise add the base to these links a second time.
    transformIndexHtml: {
      order: 'post',
      async handler(html) {
        const { head } = await load();
        return html
          .replace(/\s*<title>[\s\S]*?<\/title>/i, '')
          .replace(/<\/head>/i, `${head}\n</head>`);
      },
    },
    configureServer(server) {
      server.watcher.on('change', (file) => {
        if (watched.has(resolve(file))) {
          loaded = undefined;
          server.ws.send({ type: 'full-reload' });
        }
      });
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? '').split('?')[0]?.slice(base.length) ?? '';
        void load().then(({ files }) => {
          const file = files.get(path);
          if (file === undefined) return next();
          res.setHeader(
            'Content-Type',
            TYPES[path.slice(path.lastIndexOf('.'))] ?? 'application/octet-stream',
          );
          res.end(file);
        }, next);
      });
    },
    async generateBundle() {
      const { files } = await load();
      for (const [fileName, source] of files) this.emitFile({ type: 'asset', fileName, source });
    },
  };
}
