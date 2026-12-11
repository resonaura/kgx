/* SPDX-License-Identifier: Apache-2.0. */
import type { AppIdentity } from '../config/identity.js';
import { escapeXml } from './xml.js';

/** Icon sizes the web manifest and touch icons use. */
export const WEB_ICON_SIZES = [180, 192, 512] as const;
export const webIconPath = (size: number) => `icons/icon-${size}.png`;

/** `manifest.webmanifest`, with file handlers for the types the app owns (Chromium). */
export function webManifest(identity: AppIdentity, theme = '#000000'): string {
  const owned = identity.documents.filter((doc) => doc.owned && !doc.package);
  const manifest = {
    id: identity.id,
    name: identity.name,
    short_name: identity.shortName,
    ...(identity.description ? { description: identity.description } : {}),
    start_url: '.',
    display: 'standalone',
    background_color: theme,
    theme_color: theme,
    icons: WEB_ICON_SIZES.filter((size) => size !== 180).map((size) => ({
      src: webIconPath(size),
      sizes: `${size}x${size}`,
      type: 'image/png',
    })),
    ...(owned.length
      ? {
          file_handlers: [
            {
              action: '.',
              accept: Object.fromEntries(
                owned.map((doc) => [doc.mime, doc.extensions.map((ext) => `.${ext}`)]),
              ),
            },
          ],
        }
      : {}),
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

/** Tags for the page head: title, description, author, icons and the manifest, under `base`. */
export function webHead(identity: AppIdentity, base = ''): string {
  const meta = (name: string, content: string) =>
    content ? [`<meta name="${name}" content="${escapeXml(content)}" />`] : [];
  return [
    `<title>${escapeXml(identity.name)}</title>`,
    ...meta('application-name', identity.name),
    ...meta('description', identity.description),
    ...meta('author', identity.creator),
    `<link rel="icon" href="${base}favicon.ico" sizes="16x16 32x32 48x48" />`,
    `<link rel="icon" type="image/png" sizes="192x192" href="${base}${webIconPath(192)}" />`,
    `<link rel="apple-touch-icon" href="${base}${webIconPath(180)}" />`,
    `<link rel="manifest" href="${base}manifest.webmanifest" />`,
    ...(identity.fonts.length ? [`<link rel="stylesheet" href="${base}fonts.css" />`] : []),
  ].join('\n');
}
