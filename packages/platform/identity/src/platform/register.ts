/* SPDX-License-Identifier: Apache-2.0. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { IconLibrary } from '../bundle/desktop.js';
import { slug, type AppIdentity, type DocumentType } from '../config/identity.js';
import type { CommandRunner } from './folder.js';

const execFileAsync = promisify(execFile);

const defaultRun: CommandRunner = async (command, args) => {
  await execFileAsync(command, [...args]);
};

export type RegistryRoot = 'HKCU' | 'HKLM';
export type RegistryValueType = 'SZ' | 'DWORD';

export interface RegistryEntry {
  readonly root: RegistryRoot;
  readonly key: string;
  /** Value name, or `""` for the key's `(Default)` value. */
  readonly name: string;
  readonly type: RegistryValueType;
  readonly value: string | number;
}

export interface RegistryRemoval {
  readonly root: RegistryRoot;
  /** Keys owned exclusively by this app (safe to delete recursively). */
  readonly deleteKeys: readonly string[];
  /** Individual values to remove from shared keys (`OpenWithProgids`, `RegisteredApplications`). */
  readonly deleteValues: readonly { readonly key: string; readonly name: string }[];
}

export interface WindowsRegistrationOptions {
  /** Full path to the installed executable, e.g. `C:\\Program Files\\Notes\\notes.exe`. */
  readonly executable: string;
  /** `user` writes under `HKCU` (no admin required); `machine` writes under `HKLM` (installers). */
  readonly scope?: 'user' | 'machine';
  /** Resource-only icon DLL path and group ids so document types use `icons.dll,-<id>`. */
  readonly iconLibrary?: IconLibrary;
}

export interface WindowsUserRegistrationOptions {
  /** Full path to the installed executable. */
  readonly executable: string;
  /** Resource-only icon DLL path and group ids so document types use `icons.dll,-<id>`. */
  readonly iconLibrary?: IconLibrary;
  /** Command runner for `reg.exe` (for tests); defaults to `execFile`. */
  readonly run?: CommandRunner;
}

export interface WindowsRegistrationPlan {
  readonly root: RegistryRoot;
  readonly entries: readonly RegistryEntry[];
  readonly removal: RegistryRemoval;
}

const FULL_ROOT: Readonly<Record<RegistryRoot, string>> = {
  HKCU: 'HKEY_CURRENT_USER',
  HKLM: 'HKEY_LOCAL_MACHINE',
};

function checkPath(value: string, field: string): void {
  if (!value.trim()) throw new Error(`${field} is required.`);
  if (/[\r\n\0"]/.test(value)) {
    throw new Error(`${field} must not contain quotes, line breaks or NUL characters.`);
  }
}

/** A single safe Windows registry key segment (no path separators or control characters). */
function keySegment(value: string, fallback: string): string {
  const clean = value.replace(/[\\/\r\n\0]+/g, '-').trim();
  return clean || fallback;
}

/** Executable file name from either a Windows or POSIX path. */
function exeBaseName(executable: string): string {
  const name = executable.split(/[\\/]/).filter(Boolean).at(-1);
  if (!name) throw new Error(`Executable path "${executable}" has no file name.`);
  return name;
}

/** Document types Windows registers as files: folder packages are macOS-only. */
const fileTypes = (identity: AppIdentity) => identity.documents.filter((doc) => !doc.package);

/** ProgID for a document type, scoped to the app's reverse-DNS id so it never collides. */
export function windowsProgId(identity: AppIdentity, doc: DocumentType): string {
  const suffix = slug(doc.extensions[0] ?? doc.name) || 'document';
  return `${identity.id}.${suffix}`;
}

/**
 * Pure Windows file-association and application registration plan for installers (`machine` /
 * `HKLM`) or explicit per-user registration (`user` / `HKCU`).
 */
export function windowsRegistration(
  identity: AppIdentity,
  options: WindowsRegistrationOptions,
): WindowsRegistrationPlan {
  checkPath(options.executable, 'Executable path');
  if (options.iconLibrary) checkPath(options.iconLibrary.file, 'Icon library path');

  const root: RegistryRoot = options.scope === 'machine' ? 'HKLM' : 'HKCU';
  const exe = options.executable;
  const exeName = exeBaseName(exe);
  const openCommand = `"${exe}" "%1"`;
  const appIcon = `"${exe}",0`;
  const entries: RegistryEntry[] = [];
  const deleteKeys: string[] = [];
  const deleteValues: { readonly key: string; readonly name: string }[] = [];

  const put = (key: string, name: string, value: string | number, type: RegistryValueType = 'SZ') =>
    entries.push({ root, key, name, type, value });

  const appKey = `Software\\Classes\\Applications\\${exeName}`;
  deleteKeys.push(appKey);
  put(appKey, 'FriendlyAppName', identity.name);
  if (identity.creator) put(appKey, 'ApplicationCompany', identity.creator);
  put(appKey, 'AppUserModelID', identity.id);
  put(`${appKey}\\DefaultIcon`, '', appIcon);
  put(`${appKey}\\shell\\open\\command`, '', openCommand);

  const docs = fileTypes(identity);
  const vendorSeg = keySegment(identity.creator || identity.name, 'App');
  const appSeg = keySegment(identity.shortName || identity.name, 'App');
  const capabilitiesKey = `Software\\${vendorSeg}\\${appSeg}\\Capabilities`;

  if (docs.length) {
    deleteKeys.push(capabilitiesKey);
    put(capabilitiesKey, 'ApplicationName', identity.name);
    put(capabilitiesKey, 'ApplicationDescription', identity.description || identity.name);
    put('Software\\RegisteredApplications', identity.id, capabilitiesKey);
    deleteValues.push({ key: 'Software\\RegisteredApplications', name: identity.id });
  }

  for (const doc of docs) {
    const progId = windowsProgId(identity, doc);
    const progKey = `Software\\Classes\\${progId}`;
    deleteKeys.push(progKey);
    const iconName = `document-${slug(doc.extensions[0] ?? doc.name)}`;
    const iconId = doc.icon ? options.iconLibrary?.ids.get(iconName) : undefined;
    const docIcon =
      iconId !== undefined && options.iconLibrary
        ? `"${options.iconLibrary.file}",-${iconId}`
        : appIcon;

    put(progKey, '', doc.name);
    put(`${progKey}\\DefaultIcon`, '', docIcon);
    put(`${progKey}\\shell\\open\\command`, '', openCommand);

    for (const ext of doc.extensions) {
      const dotExt = `.${ext}`;
      put(`${appKey}\\SupportedTypes`, dotExt, '');
      put(`${capabilitiesKey}\\FileAssociations`, dotExt, progId);
      const openWithKey = `Software\\Classes\\${dotExt}\\OpenWithProgids`;
      put(openWithKey, progId, '');
      deleteValues.push({ key: openWithKey, name: progId });
      if (doc.owned) {
        put(`Software\\Classes\\${dotExt}`, '', progId);
        if (doc.mime) put(`Software\\Classes\\${dotExt}`, 'Content Type', doc.mime);
      }
    }
  }

  return { root, entries, removal: { root, deleteKeys, deleteValues } };
}

const escapeReg = (value: string) => value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');

function formatRegValue(entry: RegistryEntry): string {
  const lhs = entry.name === '' ? '@' : `"${escapeReg(entry.name)}"`;
  if (entry.type === 'DWORD') {
    const hex = (Number(entry.value) >>> 0).toString(16).padStart(8, '0');
    return `${lhs}=dword:${hex}`;
  }
  return `${lhs}="${escapeReg(String(entry.value))}"`;
}

/** Windows Registry Editor 5.00 `.reg` script that installs the app's file associations. */
export function windowsRegFile(identity: AppIdentity, options: WindowsRegistrationOptions): string {
  const plan = windowsRegistration(identity, options);
  const fullRoot = FULL_ROOT[plan.root];
  const byKey = new Map<string, RegistryEntry[]>();
  for (const entry of plan.entries) {
    const list = byKey.get(entry.key) ?? [];
    list.push(entry);
    byKey.set(entry.key, list);
  }
  const blocks = [...byKey.entries()].map(
    ([key, list]) => `[${fullRoot}\\${key}]\r\n${list.map(formatRegValue).join('\r\n')}`,
  );
  return `Windows Registry Editor Version 5.00\r\n\r\n${blocks.join('\r\n\r\n')}\r\n`;
}

/** Windows Registry Editor 5.00 `.reg` script that removes only this app's keys and values. */
export function windowsUnregFile(
  identity: AppIdentity,
  options: WindowsRegistrationOptions,
): string {
  const { removal } = windowsRegistration(identity, options);
  const fullRoot = FULL_ROOT[removal.root];
  const blocks: string[] = [];
  for (const key of removal.deleteKeys) blocks.push(`[-${fullRoot}\\${key}]`);
  const byKey = new Map<string, string[]>();
  for (const { key, name } of removal.deleteValues) {
    const list = byKey.get(key) ?? [];
    list.push(`"${escapeReg(name)}"=-`);
    byKey.set(key, list);
  }
  for (const [key, lines] of byKey) blocks.push(`[${fullRoot}\\${key}]\r\n${lines.join('\r\n')}`);
  return `Windows Registry Editor Version 5.00\r\n\r\n${blocks.join('\r\n\r\n')}\r\n`;
}

function requireWindowsRunner(run?: CommandRunner): CommandRunner {
  if (run) return run;
  if (process.platform !== 'win32') {
    throw new Error('Per-user Windows registration can only run on Windows.');
  }
  return defaultRun;
}

/**
 * Registers the app and its document types under `HKCU` via `reg.exe`. Call only in response to
 * an explicit user action; never writes `HKLM` and never runs silently.
 */
export async function registerWindowsUser(
  identity: AppIdentity,
  options: WindowsUserRegistrationOptions,
): Promise<WindowsRegistrationPlan> {
  const runner = requireWindowsRunner(options.run);
  const plan = windowsRegistration(identity, {
    executable: options.executable,
    iconLibrary: options.iconLibrary,
    scope: 'user',
  });
  for (const entry of plan.entries) {
    const nameArgs = entry.name === '' ? ['/ve'] : ['/v', entry.name];
    await runner('reg.exe', [
      'add',
      `${plan.root}\\${entry.key}`,
      ...nameArgs,
      '/t',
      `REG_${entry.type}`,
      '/d',
      String(entry.value),
      '/f',
    ]);
  }
  return plan;
}

async function deleteIfPresent(
  runner: CommandRunner,
  fullKey: string,
  valueName?: string,
): Promise<void> {
  const target = valueName !== undefined ? [fullKey, '/v', valueName] : [fullKey];
  try {
    await runner('reg.exe', ['delete', ...target, '/f']);
  } catch (error) {
    // Distinguish "already absent" (idempotent) from a real failure without relying on locale text.
    let stillExists = false;
    try {
      await runner('reg.exe', ['query', ...target]);
      stillExists = true;
    } catch {
      stillExists = false;
    }
    if (stillExists) throw error;
  }
}

/**
 * Removes this app's per-user (`HKCU`) registrations via `reg.exe`, leaving shared keys and other
 * applications untouched. Idempotent when already unregistered.
 */
export async function unregisterWindowsUser(
  identity: AppIdentity,
  options: WindowsUserRegistrationOptions,
): Promise<RegistryRemoval> {
  const runner = requireWindowsRunner(options.run);
  const { removal } = windowsRegistration(identity, {
    executable: options.executable,
    iconLibrary: options.iconLibrary,
    scope: 'user',
  });
  for (const { key, name } of removal.deleteValues) {
    await deleteIfPresent(runner, `${removal.root}\\${key}`, name);
  }
  for (const key of removal.deleteKeys) {
    await deleteIfPresent(runner, `${removal.root}\\${key}`);
  }
  return removal;
}
