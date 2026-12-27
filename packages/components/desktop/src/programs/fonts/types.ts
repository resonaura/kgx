/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { FontRoles } from '../../core/fonts.js';

export type FontCategory =
  'sans' | 'serif' | 'mono' | 'display' | 'rounded' | 'handwriting' | 'emoji';

export type FontSource = 'system' | 'user' | 'google';

export interface FontFaceInfo {
  readonly weight: number;
  readonly style: 'normal' | 'italic';
  readonly label: string;
  readonly file?: string;
  readonly sizeBytes?: number;
}

export interface FontFamilyRecord {
  readonly id: string;
  readonly family: string;
  readonly category: FontCategory;
  readonly source: FontSource;
  readonly designer: string;
  readonly license: string;
  readonly version?: string;
  readonly scripts: readonly string[];
  readonly faces: readonly FontFaceInfo[];
  readonly enabled: boolean;
  readonly isEmoji?: boolean;
  readonly isVariable?: boolean;
  readonly tables?: readonly string[];
  readonly path?: string;
}

export interface InstalledFontFile {
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly asEmoji?: boolean;
}

export interface FontsState {
  readonly families: readonly FontFamilyRecord[];
  readonly roles: FontRoles;
  readonly busy: boolean;
  readonly status?: string;
}

export interface GoogleFontCatalogItem {
  readonly family: string;
  readonly category: FontCategory;
  readonly designer: string;
  readonly license: string;
  readonly scripts: readonly string[];
  readonly weights: readonly number[];
  readonly googleSpec: string;
}

/** Renderer-neutral host port for font inspection, installation, and Linux/Web activation. */
export interface FontsHost {
  readonly state: () => FontsState;
  readonly subscribe: (listener: () => void) => () => void;
  readonly installFile: (file: InstalledFontFile) => Promise<FontFamilyRecord>;
  readonly pickFiles?: (options?: {
    readonly emoji?: boolean;
  }) => Promise<readonly InstalledFontFile[]>;
  readonly installGoogleFont?: (item: GoogleFontCatalogItem) => Promise<FontFamilyRecord>;
  readonly uninstall: (id: string) => Promise<void>;
  readonly setEnabled: (id: string, enabled: boolean) => Promise<void>;
  readonly setRole: (role: keyof FontRoles, family: string) => Promise<void>;
  readonly resetDefaults: () => Promise<void>;
  readonly copy?: (text: string) => void;
}
