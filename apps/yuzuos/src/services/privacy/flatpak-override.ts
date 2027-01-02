/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { TccAuthValue, TccClientType, TccService } from '@kgx/desktop';

const run = promisify(execFile);

const FLATPAK_ID_RE = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)+$/;

/**
 * Translates a TCC permission toggle into exact `flatpak override --user` arguments
 * so Flatpak sandboxes reflect Settings -> Privacy & Security changes immediately.
 */
export function buildFlatpakOverrideArgs(
  service: TccService,
  client: string,
  authValue: TccAuthValue,
): readonly string[] | null {
  if (!FLATPAK_ID_RE.test(client)) return null;
  const granted = authValue === 'allowed' || authValue === 'limited';
  const map: Partial<Readonly<Record<TccService, readonly [allow: string, deny: string]>>> = {
    'full-disk-access': ['--filesystem=host', '--nofilesystem=host'],
    'app-management': ['--filesystem=~/Applications', '--nofilesystem=~/Applications'],
    'files:desktop': ['--filesystem=xdg-desktop', '--nofilesystem=xdg-desktop'],
    'files:documents': ['--filesystem=xdg-documents', '--nofilesystem=xdg-documents'],
    'files:downloads': ['--filesystem=xdg-download', '--nofilesystem=xdg-download'],
    'files:removable-volumes': ['--filesystem=/run/media', '--nofilesystem=/run/media'],
    'files:network-volumes': ['--filesystem=/mnt', '--nofilesystem=/mnt'],
    photos: ['--filesystem=xdg-pictures', '--nofilesystem=xdg-pictures'],
    camera: ['--device=all', '--nodevice=all'],
    microphone: ['--socket=pulseaudio', '--nosocket=pulseaudio'],
    bluetooth: ['--allow=bluetooth', '--disallow=bluetooth'],
    'local-network': ['--share=network', '--unshare=network'],
  };
  const pair = map[service];
  if (!pair) return null;
  return ['override', '--user', granted ? pair[0] : pair[1], client];
}

export async function applyFlatpakTccOverride(
  service: TccService,
  client: string,
  clientType: TccClientType | undefined,
  authValue: TccAuthValue,
  report: (message: string) => void = () => undefined,
): Promise<boolean> {
  if (clientType !== 'flatpak_id' || process.platform !== 'linux') return false;
  const args = buildFlatpakOverrideArgs(service, client, authValue);
  if (!args) return false;
  try {
    await run('flatpak', [...args], { timeout: 10_000 });
    return true;
  } catch (error) {
    report(`flatpak override (${client}, ${service}): ${String(error)}`);
    return false;
  }
}
