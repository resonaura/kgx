/* SPDX-License-Identifier: Apache-2.0. */
import type { MobileNotifications } from './notice.js';
import type { MobileLinking } from './launch.js';

export interface MobileClipboard {
  hasStringAsync(): Promise<boolean>;
  getStringAsync(): Promise<string>;
  setStringAsync(text: string): Promise<boolean>;
}

export interface MobileSecureStore {
  isAvailableAsync(): Promise<boolean>;
  getItemAsync(key: string, options: { keychainService: string }): Promise<string | null>;
  setItemAsync(key: string, value: string, options: { keychainService: string }): Promise<void>;
  deleteItemAsync(key: string, options: { keychainService: string }): Promise<void>;
}

export interface MobileAppearance {
  getColorScheme(): string | null | undefined;
  addChangeListener(listener: (event: { colorScheme: string | null | undefined }) => void): {
    remove(): void;
  };
}

export interface MobileFile {
  readonly name: string;
  bytes(): Promise<Uint8Array>;
  write(bytes: Uint8Array): Promise<void>;
}

export interface MobileFileSystem {
  readonly File: new (uri: string) => MobileFile;
  readonly Directory?: {
    pickDirectoryAsync(): Promise<{
      list(): readonly { readonly name: string }[];
      createFile(name: string, mimeType: string | null): MobileFile;
    }>;
  };
}

export interface MobileDocumentPicker {
  getDocumentAsync(options: {
    multiple: boolean;
    copyToCacheDirectory: true;
  }): Promise<
    | { canceled: true }
    | { canceled: false; assets: readonly { readonly name: string; readonly uri: string }[] }
  >;
}

/** Pass the actual Expo modules and React Native Platform/Appearance objects; no wrappers needed. */
export interface MobileModules {
  readonly Platform: { readonly OS: string; readonly Version: string | number };
  readonly Clipboard?: MobileClipboard;
  readonly SecureStore?: MobileSecureStore;
  readonly Appearance?: MobileAppearance;
  readonly FileSystem?: MobileFileSystem;
  readonly DocumentPicker?: MobileDocumentPicker;
  readonly Notifications?: MobileNotifications;
  /** React Native's Linking, for deep links and shared files. */
  readonly Linking?: MobileLinking;
}

export interface MobileAppOptions {
  readonly appId: string;
  readonly appName?: string;
  readonly modules: MobileModules;
}
