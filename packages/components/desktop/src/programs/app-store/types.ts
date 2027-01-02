/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { Port } from '../../core/ports.js';
import type { PrivacyPort } from '../../privacy/ports.js';
import type { TccService } from '../../privacy/types.js';

export type DistroFamily =
  | 'debian-ubuntu'
  | 'fedora'
  | 'arch'
  | 'nixos'
  | 'open-suse'
  | 'void'
  | 'alpine'
  | 'immutable'
  | 'unknown';

export type PackageSource =
  'auto' | 'flatpak' | 'native' | 'yuzu-repo' | 'appimage' | 'recipe' | 'windows-compat';

export type YuzuChannel = 'stable' | 'beta' | 'dev';

export type CompatibilityTier =
  | 'native-linux'
  | 'yuzu-original'
  | 'proton-gold'
  | 'patched-wine'
  | 'curated-recipe'
  | 'seamless-vm';

export type StoreSection =
  'discover' | 'create' | 'work' | 'play' | 'develop' | 'categories' | 'updates' | 'installed';

export interface StoreDistroInfo {
  readonly id: string;
  readonly name: string;
  readonly prettyName: string;
  readonly versionId: string;
  readonly family: DistroFamily;
  readonly declarativeSafe: boolean;
  readonly hasFlatpak: boolean;
  readonly hasFlathubUser: boolean;
  readonly hasPackagekit: boolean;
  readonly hasFwupd: boolean;
  readonly nativeManager?: string | null;
  readonly aurHelper?: string | null;
  readonly defaultSource: PackageSource;
}

export interface ReleaseNote {
  readonly version: string;
  readonly date: string;
  readonly notes: string;
}

export interface StoreReview {
  readonly id: string;
  readonly appId: string;
  readonly author: string;
  readonly rating: number;
  readonly summary: string;
  readonly description: string;
  readonly date: string;
  readonly source: 'GNOME ODRS' | 'YuzuOS Community' | string;
  readonly version: string;
}

export interface RatingSummary {
  readonly average: number;
  readonly total: number;
  /** Counts for [1-star, 2-star, 3-star, 4-star, 5-star]. */
  readonly stars: readonly [number, number, number, number, number];
}

export interface StoreScreenshot {
  readonly id: string;
  readonly title: string;
  readonly caption: string;
  readonly imageUrl?: string;
  /** Fallback gradient colors for offline / testbench preview renders. */
  readonly gradient?: readonly [string, string];
}

export interface StoreApp {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  readonly publisher: string;
  readonly verified: boolean;
  readonly iconUrl?: string | null;
  /** Composited Liquid Glass squircle PNG/SVG data URL or cached path. */
  readonly compositedIcon?: string | null;
  /** Accent gradient backing for adaptive icon plate when transparent or remote icon unavailable. */
  readonly iconTone?: readonly [string, string];
  readonly iconGlyph?: string;
  readonly categories: readonly string[];
  readonly section: Exclude<StoreSection, 'categories' | 'updates' | 'installed'>;
  readonly collection?:
    'essential-creators' | 'gaming-ready' | 'windows-classics' | 'yuzu-originals';
  readonly hero?: {
    readonly eyebrow: string;
    readonly headline: string;
    readonly gradient: readonly [string, string];
  };
  readonly source: PackageSource;
  readonly availableSources: readonly PackageSource[];
  readonly compatibility: CompatibilityTier;
  readonly compatibilityLabel: string;
  readonly version: string;
  readonly sizeBytes: number;
  readonly rating: number;
  readonly reviewCount: number;
  readonly installed: boolean;
  readonly updateAvailable?: string | null;
  readonly permissions: readonly TccService[];
  readonly flatpakId?: string | null;
  readonly nativePkg?: string | null;
  readonly recipeId?: string | null;
  readonly nixAttr?: string | null;
  readonly license: string;
  readonly homepage?: string | null;
  readonly screenshots: readonly StoreScreenshot[];
  readonly description: string;
  readonly releases: readonly ReleaseNote[];
  readonly bundlePath?: string | null;
}

export interface InstallProgressEvent {
  readonly appId: string;
  readonly source: PackageSource;
  readonly phase: string;
  readonly progress: number;
  readonly message: string;
  readonly done: boolean;
  readonly error?: string | null;
}

export interface NixSnippet {
  readonly appId: string;
  readonly flatpakSnippet: string;
  readonly configurationNixSnippet: string;
  readonly profileCommand?: string | null;
}

export type CompatRuntimeKind =
  'ge-proton' | 'wine-adobe-2026' | 'wine-staging' | 'seamless-kvm' | 'native-flatpak';

export type RecipeModeKind =
  'native-wine' | 'seamless-kvm' | 'custom-local-installer' | 'proton-umu' | 'native-flatpak';

export interface RecipeModeSpec {
  readonly id: string;
  readonly kind: RecipeModeKind;
  readonly label: string;
  readonly subtitle: string;
  readonly runtime: CompatRuntimeKind;
  readonly verbs: readonly string[];
  readonly requiresLocalInstaller: boolean;
  readonly recommended: boolean;
}

export interface CuratedRecipe {
  readonly id: string;
  readonly appId: string;
  readonly name: string;
  readonly subtitle: string;
  readonly publisher: string;
  readonly umuId?: string | null;
  readonly compatibilityLabel: string;
  readonly modes: readonly RecipeModeSpec[];
  readonly notes: string;
}

export interface CompatRuntimeInventory {
  readonly compatRoot: string;
  readonly umuLauncher?: string | null;
  readonly steamRuntimeSniper?: string | null;
  readonly geProton?: string | null;
  readonly protonfixesPresent: boolean;
  readonly wineAdobe2026?: string | null;
  readonly wineStaging?: string | null;
  readonly bwrapAvailable: boolean;
  readonly kvmRdpAvailable: boolean;
}

export interface CompatPrefixRecord {
  readonly id: string;
  readonly appName: string;
  readonly prefixPath: string;
  readonly runtime: CompatRuntimeKind;
  readonly recipeId?: string | null;
  readonly exePath: string;
  readonly iconPath?: string | null;
  readonly bundlePath?: string | null;
  readonly createdAt: number;
}

export interface ExeInspection {
  readonly path: string;
  readonly fileName: string;
  readonly sha256: string;
  readonly isMsi: boolean;
  readonly matchedRecipe?: CuratedRecipe | null;
  readonly recommendedRuntime: CompatRuntimeKind;
  readonly extractedIconPath?: string | null;
  readonly requiredVerbs: readonly string[];
}

export interface ExeLaunchResult {
  readonly ok: boolean;
  readonly prefix: CompatPrefixRecord;
  readonly pid?: number | null;
  readonly commandSummary: string;
  readonly message: string;
}

export type OsUpdateCategory = 'system' | 'kernel' | 'driver' | 'firmware' | 'yuzu-core';

export interface OsUpdateItem {
  readonly id: string;
  readonly name: string;
  readonly category: OsUpdateCategory;
  readonly currentVersion: string;
  readonly newVersion: string;
  readonly sizeBytes: number;
  readonly summary: string;
  readonly changelog: string;
  readonly requiresRestart: boolean;
  readonly source: string;
}

export interface OsUpdateState {
  readonly distro: StoreDistroInfo;
  readonly channel: YuzuChannel;
  readonly automaticChecks: boolean;
  readonly lastCheckedAt: number | null;
  readonly checking: boolean;
  readonly installing: boolean;
  readonly progress: number;
  readonly statusMessage: string;
  readonly requiresRestart: boolean;
  readonly declarativeRebuildCommand?: string | null;
  readonly updates: readonly OsUpdateItem[];
}

export interface SoftwareUpdatePort extends Port<OsUpdateState> {
  readonly checkNow: () => Promise<void>;
  readonly installUpdates: (includeFirmware?: boolean) => Promise<void>;
  readonly setAutomaticChecks: (enabled: boolean) => Promise<void>;
  readonly setChannel: (channel: YuzuChannel) => Promise<void>;
  /** Optional explicit trigger for NixOS declarative rebuild in terminal. */
  readonly runDeclarativeRebuild?: () => void;
}

export interface StoreProvider {
  readonly mode: 'linux-daemon' | 'mock-testbench';
  readonly distro: () => Promise<StoreDistroInfo>;
  readonly listCatalog: () => Promise<readonly StoreApp[]>;
  readonly search: (query: string) => Promise<readonly StoreApp[]>;
  readonly getDetails: (appId: string) => Promise<StoreApp | null>;
  readonly getReviews: (appId: string) => Promise<{
    readonly reviews: readonly StoreReview[];
    readonly summary: RatingSummary;
  }>;
  readonly submitReview: (input: {
    readonly appId: string;
    readonly author: string;
    readonly rating: number;
    readonly summary: string;
    readonly description: string;
    readonly version: string;
  }) => Promise<StoreReview>;
  readonly install: (
    appId: string,
    source: PackageSource,
    onProgress: (event: InstallProgressEvent) => void,
  ) => Promise<void>;
  readonly update: (
    appId: string,
    source: PackageSource,
    onProgress: (event: InstallProgressEvent) => void,
  ) => Promise<void>;
  readonly remove: (appId: string, source: PackageSource) => Promise<void>;
  readonly openApp: (appId: string) => Promise<void>;
  readonly getChannel: () => Promise<{ readonly channel: YuzuChannel; readonly repoUrl: string }>;
  readonly setChannel: (
    channel: YuzuChannel,
    repoUrl?: string,
  ) => Promise<{ readonly channel: YuzuChannel; readonly repoUrl: string }>;
  readonly getNixSnippet: (
    appId: string,
    flatpakId?: string | null,
    nixAttr?: string | null,
  ) => Promise<NixSnippet>;
  /** Optional testbench toggle to preview NixOS declarative-safe UI. */
  readonly setSimulatedDistro?: (family: DistroFamily) => Promise<StoreDistroInfo>;
}

export interface CompatProvider {
  readonly mode: 'linux-daemon' | 'mock-testbench';
  readonly inventory: () => Promise<CompatRuntimeInventory>;
  readonly recipes: () => Promise<readonly CuratedRecipe[]>;
  readonly prefixes: () => Promise<readonly CompatPrefixRecord[]>;
  readonly ensureRuntime: (runtime: CompatRuntimeKind) => Promise<CompatRuntimeInventory>;
  readonly inspectExe: (path: string) => Promise<ExeInspection>;
  readonly launchExe: (options: {
    readonly path: string;
    readonly recipeId?: string;
    readonly modeId?: string;
  }) => Promise<ExeLaunchResult>;
  readonly pickLocalInstaller?: () => Promise<string | null>;
}

export interface AppStoreHost {
  readonly store: StoreProvider;
  readonly compat: CompatProvider;
  readonly privacy?: Pick<PrivacyPort, 'check' | 'request'> & {
    readonly openCategoryInSettings?: PrivacyPort['openCategoryInSettings'];
  };
  readonly copy?: (text: string) => void;
  readonly openSettingsPage?: (page: string) => void;
}
