/* SPDX-License-Identifier: Apache-2.0. */
import type { AppIdentity } from '../config/identity.js';
import { slug } from '../config/identity.js';
import { isNativeFontFormat } from './fonts.js';

/** Family-to-file map of native `.ttf`/`.otf` fonts for Expo `useFonts()` or `expo-font`. */
export function expoFontMap(identity: AppIdentity): Record<string, string> {
  const out: Record<string, string> = {};
  for (const font of identity.fonts) {
    if (!isNativeFontFormat(font.format)) continue;
    const key =
      font.weight === 400 && font.style === 'normal'
        ? font.family
        : `${font.family}-${Array.isArray(font.weight) ? `${font.weight[0]}_${font.weight[1]}` : font.weight}-${font.style}`;
    out[key] = `./${font.file.replace(/^\.\//, '')}`;
  }
  return out;
}

/** An Android application id from a reverse-DNS id: segments may not hold dashes or start with digits. */
export function androidPackage(id: string): string {
  return id
    .split('.')
    .map((part) => part.replace(/-/g, '_').replace(/^(\d)/, '_$1'))
    .join('.');
}

/** The identity part of an Expo config (`expo` in app.json), to merge over the project's own. */
export function expoConfig(identity: AppIdentity, icon = identity.icon.png) {
  const files = identity.documents.filter((doc) => !doc.package);
  const owned = identity.documents.filter((doc) => doc.owned);
  const nativeFonts = identity.fonts
    .filter((font) => isNativeFontFormat(font.format))
    .map((font) => `./${font.file.replace(/^\.\//, '')}`);
  return {
    name: identity.name,
    slug: slug(identity.name) || slug(identity.id),
    version: identity.version.split('-')[0] ?? identity.version,
    icon,
    ...(identity.description ? { description: identity.description } : {}),
    ...(nativeFonts.length
      ? { plugins: [['expo-font', { fonts: nativeFonts }] as [string, { fonts: string[] }]] }
      : {}),
    ios: {
      bundleIdentifier: identity.id,
      buildNumber: String(identity.build),
      ...(identity.documents.length
        ? {
            infoPlist: {
              LSSupportsOpeningDocumentsInPlace: true,
              CFBundleDocumentTypes: identity.documents.map((doc) => ({
                CFBundleTypeName: doc.name,
                CFBundleTypeRole: doc.role === 'viewer' ? 'Viewer' : 'Editor',
                LSItemContentTypes: [doc.uti],
                LSHandlerRank: doc.owned ? 'Owner' : 'Alternate',
              })),
              ...(owned.length
                ? {
                    UTExportedTypeDeclarations: owned.map((doc) => ({
                      UTTypeIdentifier: doc.uti,
                      UTTypeDescription: doc.name,
                      UTTypeConformsTo: doc.package ? ['com.apple.package'] : ['public.data'],
                      UTTypeTagSpecification: {
                        'public.filename-extension': [...doc.extensions],
                        'public.mime-type': [doc.mime],
                      },
                    })),
                  }
                : {}),
            },
          }
        : {}),
    },
    android: {
      package: androidPackage(identity.id),
      versionCode: identity.build,
      adaptiveIcon: { foregroundImage: icon, backgroundColor: '#000000' },
      ...(files.length
        ? {
            intentFilters: [
              {
                action: 'VIEW',
                category: ['DEFAULT', 'BROWSABLE'],
                data: files.flatMap((doc) => [
                  { scheme: 'content', mimeType: doc.mime },
                  { scheme: 'file', mimeType: doc.mime },
                ]),
              },
            ],
          }
        : {}),
    },
  };
}
