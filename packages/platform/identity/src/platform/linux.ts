/* SPDX-License-Identifier: Apache-2.0. */
import { CATEGORIES } from '../config/category.js';
import type { AppIdentity, DocumentType } from '../config/identity.js';
import { escapeXml } from './xml.js';

/** The icon theme name of a document type's icon, as freedesktop derives it from the MIME type. */
export const mimeIconName = (doc: DocumentType) => doc.mime.replace('/', '-');

/** Document types Linux can register: folders cannot be one document there. */
const fileTypes = (identity: AppIdentity) => identity.documents.filter((doc) => !doc.package);

function desktopValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/\t/g, '\\t')
    .replace(/^ /, '\\s');
}

/** `<id>.desktop`; `exec` is the command in PATH or an absolute path without spaces. */
export function desktopEntry(identity: AppIdentity, exec: string): string {
  if (/\s/.test(exec))
    throw new Error(`The Linux launcher command "${exec}" must not contain spaces.`);
  const mime = fileTypes(identity).map((doc) => doc.mime);
  const categories = identity.category ? CATEGORIES[identity.category].linux : ['Utility'];
  const lines = [
    '[Desktop Entry]',
    'Type=Application',
    'Version=1.5',
    `Name=${desktopValue(identity.name)}`,
    identity.description ? `Comment=${desktopValue(identity.description)}` : '',
    `Exec=${exec}${mime.length ? ' %F' : ''}`,
    `Icon=${identity.id}`,
    'Terminal=false',
    `Categories=${categories.join(';')};`,
    mime.length ? `MimeType=${mime.join(';')};` : '',
    `StartupWMClass=${identity.id}`,
  ];
  return `${lines.filter(Boolean).join('\n')}\n`;
}

/** shared-mime-info XML for the types the app owns, or undefined when it owns none. */
export function mimeInfo(identity: AppIdentity): string | undefined {
  const owned = fileTypes(identity).filter((doc) => doc.owned);
  if (!owned.length) return undefined;
  const types = owned.map((doc) =>
    [
      `  <mime-type type="${escapeXml(doc.mime)}">`,
      `    <comment>${escapeXml(doc.name)}</comment>`,
      `    <icon name="${escapeXml(mimeIconName(doc))}"/>`,
      ...doc.extensions.map((ext) => `    <glob pattern="*.${escapeXml(ext)}"/>`),
      '  </mime-type>',
    ].join('\n'),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<mime-info xmlns="http://www.freedesktop.org/standards/shared-mime-info">',
    ...types,
    '</mime-info>',
    '',
  ].join('\n');
}

/** AppStream metainfo, which software centres read. */
export function appStream(identity: AppIdentity): string {
  const element = (tag: string, value: string | undefined, attrs = '') =>
    value ? [`  <${tag}${attrs}>${escapeXml(value)}</${tag}>`] : [];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<component type="desktop-application">',
    ...element('id', identity.id),
    '  <metadata_license>CC0-1.0</metadata_license>',
    ...element('name', identity.name),
    ...element('summary', identity.description || identity.name),
    ...(identity.creator
      ? ['  <developer>', `    <name>${escapeXml(identity.creator)}</name>`, '  </developer>']
      : []),
    ...element('url', identity.homepage, ' type="homepage"'),
    ...element('launchable', `${identity.id}.desktop`, ' type="desktop-id"'),
    '  <releases>',
    `    <release version="${escapeXml(identity.version)}"/>`,
    '  </releases>',
    '</component>',
    '',
  ].join('\n');
}
