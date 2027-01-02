/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { dataFolders, orNothing, type Env } from '@kgx/yuzu-registry/node';

/** Where the system itself lies. The host of a program says so, whose bundle may be anywhere. */
export const SYSTEM = 'YUZU_SYSTEM';

/** A folder that comes with the system. There is none for a program that brings its own host. */
export const systemFolder = (env: Env, path: string): string | undefined =>
  env[SYSTEM] ? join(env[SYSTEM], path) : undefined;

const home = (env: Env): string => env.HOME ?? homedir();

export type ConfigDomain = 'appearance' | 'wallpaper' | 'desktop';

/** Declarative user system configuration directory (`$XDG_CONFIG_HOME/yuzuos`). */
export const configFolder = (env: Env): string =>
  join(env.XDG_CONFIG_HOME || join(home(env), '.config'), 'yuzuos');

/** Ordered config search hierarchy: user overrides first, then `$XDG_CONFIG_DIRS/yuzuos`. */
export function configSearchFolders(env: Env): readonly string[] {
  const dirs = (env.XDG_CONFIG_DIRS || '/etc/xdg')
    .split(':')
    .filter((entry) => entry.startsWith('/'))
    .map((entry) => join(entry, 'yuzuos'));
  return [...new Set([configFolder(env), ...dirs])];
}

/** Per-domain declarative config file (`appearance.json`, `wallpaper.json`, `desktop.json`). */
export const configDomainFile = (env: Env, domain: ConfigDomain): string =>
  join(configFolder(env), `${domain}.json`);

/** Ephemeral window and space session state (`$XDG_STATE_HOME/yuzuos/session.json`). */
export const sessionFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/session.json');

/** Legacy combined desktop state file kept for transparent upgrade migration. */
export const stateFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/desktop.json');

/** How the account of the person looks. */
export const accountFile = (env: Env): string => join(configFolder(env), 'account.json');

/** The settings of the programs in bundles. */
export const programsFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/programs.json');

/** Placed desktop & Notification Center widgets and per-instance configurations. */
export const widgetsFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/widgets.json');

/** How the person prints: their presets for the sheet. All programs have the same. */
export const presetsFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/printing.json');

/** The person's own filters for colours. All programs have the same. */
export const filtersFile = (env: Env): string =>
  join(env.XDG_CONFIG_HOME || join(home(env), '.config'), 'yuzuos/filters.json');

/** How Digital Color Meter shows what it reads. */
export const meterFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/meter.json');

/** What Magnifier looked through and took. */
export const magnifierFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/magnifier.json');

/** How the screen reader speaks and shows. The shell reads with it, and its program changes it. */
export const voiceoverFile = (env: Env): string =>
  join(env.XDG_CONFIG_HOME || join(home(env), '.config'), 'yuzuos/voiceover.json');

/** The signatures that the person signs documents with. */
export const signaturesFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/viewer/signatures.json');
};

/** What the person did to photos, and their albums. The photos themselves are where they are. */
export const photosFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/photos/library.json');
};

/** The settings of a program that runs on another desktop, which no shell keeps. */
export const aloneFile = (env: Env, app: string): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/alone', `${app}.json`);

/** The events of the person: the calendar writes them, and the shell reads them for its alarms. */
export const calendarFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/calendar/calendar.db');
};

/** The reminders: their program writes them, and the shell and the calendar read them. */
export const remindersFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/reminders/reminders.db');
};

/** What is known of the recordings of the voice. Their sound is in `sounds` beside it. */
export const voiceFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/voice/voice.db');
};

/** The voice of the system, when the person has it. */
export const speechFolder = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/speech/supertonic-3');
};

/** The mail of the person. The files that came with it are in `files` beside it. */
export const mailFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/mail/mail.db');
};

/** Persistent Messages preferences and connected transport configs (secrets stay in Keychain). */
export const messagesFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/messages/state.json');
};

/** Persistent Music EQ and UI preferences (`$XDG_DATA_HOME/yuzuos/music/state.json`). */
export const musicFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/music/state.json');
};

/** The alarms and timers: their program writes them, and the shell looks whether one is set. */
export const clockFile = (env: Env): string => join(dirname(stateFile(env)), 'clock.json');

/** The notes on the desktop, with their pictures in them. */
export const stickiesFile = (env: Env): string => join(dirname(stateFile(env)), 'stickies.json');

/** The shortcuts: their program writes them, and the shell and Files read them. */
export const shortcutsFile = (env: Env): string => join(dirname(stateFile(env)), 'shortcuts.json');

/** Nearby sharing visibility, device name, and enabled protocols. */
export const nearbyFile = (env: Env): string => join(dirname(stateFile(env)), 'nearby.json');

/** Private TLS certificate directory for Nearby sharing (`$XDG_DATA_HOME/yuzuos/nearby`). */
export const nearbyFolder = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/nearby');
};

export const notesFile = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/notes/notes.db');
};

/** What the search remembers: `habits.json`, `timers.json`. */
export const searchFile = (env: Env, name: string): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/search', name);

export const cacheFolder = (env: Env): string =>
  join(env.XDG_CACHE_HOME || join(home(env), '.cache'), 'yuzuos');

/** Cache directory for rendered wallpaper thumbnails (`$XDG_CACHE_HOME/yuzuos/wallpapers`). */
export const wallpaperCacheFolder = (env: Env): string => join(cacheFolder(env), 'wallpapers');

/** User-owned wallpaper packs and imported photos (`$XDG_DATA_HOME/yuzuos/wallpapers`). */
export const userWallpaperFolder = (env: Env): string => {
  const [data = join(home(env), '.local/share')] = dataFolders(env);
  return join(data, 'yuzuos/wallpapers');
};

/**
 * Ordered Linux wallpaper discovery paths (highest priority first):
 * 1. `$XDG_DATA_HOME/yuzuos/wallpapers` (user packs & imported photos)
 * 2. `$XDG_PICTURES_DIR/Wallpapers` (personal pictures library)
 * 3. User-added extra folders from Settings
 * 4. Bundled YuzuOS system packs (`share/yuzuos/wallpapers`)
 * 5. `$XDG_DATA_DIRS/yuzuos/wallpapers` (`/usr/local/share/yuzuos/wallpapers`, `/usr/share/yuzuos/wallpapers`)
 * 6. Standard freedesktop backgrounds (`~/.local/share/backgrounds`, `/usr/share/backgrounds`)
 */
export function wallpaperFolders(
  env: Env,
  options: {
    readonly bundled?: string;
    readonly pictures?: string;
    readonly extra?: readonly string[];
  } = {},
): readonly string[] {
  const userHome = home(env);
  const [userData = join(userHome, '.local/share'), ...systemData] = dataFolders(env);
  const pictures = options.pictures ?? join(userHome, 'Pictures');
  const raw = [
    join(userData, 'yuzuos/wallpapers'),
    join(pictures, 'Wallpapers'),
    ...(options.extra ?? []),
    ...(options.bundled ? [options.bundled] : []),
    ...systemData.map((dir) => join(dir, 'yuzuos/wallpapers')),
    join(userData, 'backgrounds'),
    ...systemData.map((dir) => join(dir, 'backgrounds')),
  ].filter((dir) => dir.startsWith('/'));
  return [...new Set(raw)];
}

/** The folders of the person by the names they have here: `XDG_MUSIC_DIR="$HOME/Musik"`. */
export async function userPlaces(
  env: Env,
  homeDir: string,
): Promise<Readonly<Record<string, string>>> {
  const file = join(env.XDG_CONFIG_HOME || join(homeDir, '.config'), 'user-dirs.dirs');
  const text = (await orNothing(readFile(file, 'utf8'))) ?? '';
  const names: Readonly<Record<string, string>> = {
    DESKTOP: 'desktop',
    DOCUMENTS: 'documents',
    DOWNLOAD: 'downloads',
    MUSIC: 'music',
    PICTURES: 'pictures',
    VIDEOS: 'videos',
  };
  const places: Record<string, string> = {};
  for (const [, key = '', value = ''] of text.matchAll(/^XDG_(\w+)_DIR="(.*)"\s*$/gm)) {
    const path = value.replace(/^\$HOME(?=\/|$)/, homeDir).replace(/(?<=.)\/+$/, '');
    // `$HOME/` alone says that there is no such folder.
    if (names[key] !== undefined && path.startsWith('/') && path !== homeDir)
      places[names[key]] = path;
  }
  return places;
}

/** Where it is written which programs the person has allowed. */
export const trustedFile = (env: Env): string =>
  join(env.XDG_STATE_HOME || join(home(env), '.local/state'), 'yuzuos/trusted.json');
