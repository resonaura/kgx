/* SPDX-License-Identifier: Apache-2.0. */
import { CATEGORIES } from '../config/category.js';
import type { AppIdentity, DocumentType } from '../config/identity.js';
import { plist, type PlistValue } from './xml.js';

export interface BundleFiles {
  /** File name of the executable in `Contents/MacOS`. */
  readonly executable: string;
  /** `.icns` names in `Contents/Resources`: the app's, and one per document type that has its own. */
  readonly appIcon: string;
  readonly documentIcons?: ReadonlyMap<DocumentType, string>;
  /** Oldest macOS release the app runs on. */
  readonly minimumSystemVersion?: string;
}

/** The `Info.plist` for the app bundle: identity, category, document and exported types. */
export function infoPlist(identity: AppIdentity, files: BundleFiles): string {
  const iconOf = (doc: DocumentType) => files.documentIcons?.get(doc) ?? files.appIcon;
  const owned = identity.documents.filter((doc) => doc.owned);
  const documentTypes = identity.documents.map((doc): PlistValue => ({
    CFBundleTypeName: doc.name,
    CFBundleTypeRole: doc.role === 'viewer' ? 'Viewer' : 'Editor',
    CFBundleTypeIconFile: iconOf(doc),
    LSItemContentTypes: [doc.uti],
    LSHandlerRank: doc.owned ? 'Owner' : 'Alternate',
    LSTypeIsPackage: doc.package || undefined,
  }));
  const exported = owned.map((doc): PlistValue => ({
    UTTypeIdentifier: doc.uti,
    UTTypeDescription: doc.name,
    UTTypeIconFile: iconOf(doc),
    UTTypeConformsTo: doc.package
      ? ['com.apple.package', 'public.composite-content']
      : ['public.data'],
    UTTypeTagSpecification: {
      'public.filename-extension': [...doc.extensions],
      'public.mime-type': [doc.mime],
    },
  }));
  const category = identity.category ? CATEGORIES[identity.category].macos : undefined;
  return plist({
    CFBundleDevelopmentRegion: 'en',
    CFBundleExecutable: files.executable,
    CFBundleIconFile: files.appIcon,
    CFBundleIdentifier: identity.id,
    CFBundleInfoDictionaryVersion: '6.0',
    CFBundleName: identity.shortName.slice(0, 15),
    CFBundleDisplayName: identity.name,
    CFBundlePackageType: 'APPL',
    CFBundleShortVersionString: identity.version.split('-')[0] ?? identity.version,
    CFBundleVersion: String(identity.build),
    CFBundleGetInfoString: identity.description || undefined,
    NSHumanReadableCopyright: identity.copyright || undefined,
    LSApplicationCategoryType: category ? `public.app-category.${category}` : undefined,
    LSMinimumSystemVersion: files.minimumSystemVersion ?? '11.0',
    NSHighResolutionCapable: true,
    NSSupportsAutomaticGraphicsSwitching: true,
    CFBundleDocumentTypes: documentTypes.length ? documentTypes : undefined,
    UTExportedTypeDeclarations: exported.length ? exported : undefined,
  });
}
