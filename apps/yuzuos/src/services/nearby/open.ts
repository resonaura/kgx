/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { homedir, hostname } from 'node:os';
import { extname, join } from 'node:path';
import type { NearbyPort, SystemDialogsPort } from '@kgx/desktop';
import type { DBusConnection } from '@kgx/platform-desktop';
import type { Env } from '@kgx/yuzu-registry/node';
import { cacheFolder, nearbyFile, nearbyFolder } from '../../apps/folders.js';
import { openStore } from '../store.js';
import { advertise } from './advert.js';
import { openAir } from './air/way.js';
import { openAvahi, type Announcer } from './avahi.js';
import { openCertificate, type Certificate } from './certificate.js';
import { gather } from './files.js';
import { openLocalSend } from './localsend.js';
import { openNearby } from './manager.js';
import { openObex } from './obex.js';
import { openQuick } from './quick/way.js';
import { isBlocked, openPorts } from './wall.js';
import { NearbyError } from './way.js';

const MIME_BY_EXT: Readonly<Record<string, string>> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.heic': 'image/heic',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.json': 'application/json',
  '.html': 'text/html',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.ts': 'text/typescript',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
};

const mimeOfPath = async (path: string): Promise<string> =>
  MIME_BY_EXT[extname(path).toLowerCase()] ?? 'application/octet-stream';

export interface LinuxNearbyOptions {
  readonly env: Env;
  readonly system: DBusConnection | null;
  readonly session: DBusConnection | null;
  readonly downloads?: string | undefined;
  readonly openLink: (link: string) => void;
  readonly systemDialogs: SystemDialogsPort;
  readonly report: (message: string) => void;
}

/**
 * Starts the native Linux Nearby sharing service (AirDrop + Quick Share + LocalSend + Bluetooth
 * OBEX) with zero demo peers and real local-network discovery/TLS/BLE wakeups.
 */
export function openLinuxNearby({
  env,
  system,
  session,
  downloads,
  openLink,
  systemDialogs,
  report,
}: LinuxNearbyOptions): { readonly port: NearbyPort; readonly stop: () => Promise<void> } {
  const folder = downloads ?? join(env.HOME ?? homedir(), 'Downloads');
  const store = openStore(nearbyFile(env), report);
  let certPromise: Promise<Certificate> | undefined;
  const cert = (): Promise<Certificate> => {
    certPromise ??= openCertificate(nearbyFolder(env)).catch((error: unknown) => {
      certPromise = undefined;
      throw error;
    });
    return certPromise;
  };
  let announcer: Announcer | undefined;
  const avahi = async (): Promise<Announcer> => {
    if (!system) throw new NearbyError('Avahi is not available on this computer.');
    if (!(await system.hasOwner('org.freedesktop.Avahi').catch(() => false))) {
      throw new NearbyError('Avahi is not running on this computer.');
    }
    announcer ??= openAvahi(system, report);
    return announcer;
  };

  const nearby = openNearby({
    store,
    computer: hostname() || 'YuzuOS',
    folder,
    gather: (paths) => gather(paths, mimeOfPath),
    ways: {
      air: async (desk) => openAir(desk, await avahi(), await cert()),
      quick: async (desk) => openQuick(desk, await avahi()),
      localsend: async (desk) => openLocalSend({ own: await cert(), desk }),
      bluetooth: async (desk) => {
        if (!session || !system) {
          throw new NearbyError('Bluetooth file sharing is not available on this computer.');
        }
        return openObex({
          session,
          system,
          desk,
          cache: join(cacheFolder(env), 'nearby-bt'),
        });
      },
    },
    openLink,
    askCode: async (name) => {
      const answer = await systemDialogs.present({
        title: 'Nearby',
        description: `Enter the PIN shown on ${name}`,
        fields: [{ id: 'code', label: 'PIN', kind: 'text' }],
        actions: [
          { id: 'cancel', label: 'Cancel', variant: 'secondary' },
          { id: 'ok', label: 'Send', variant: 'primary' },
        ],
      });
      return answer.action === 'ok' ? (answer.values.code ?? '').trim() || null : null;
    },
    ...(system ? { advertise: () => advertise(system, report) } : {}),
    blocked: () => isBlocked(),
    unblock: () => openPorts(),
    report,
  });
  const leave = system
    ?.subscribe(
      {
        interface: 'org.freedesktop.DBus',
        member: 'NameOwnerChanged',
        arg0: 'org.freedesktop.Avahi',
      },
      ([, , owner]) => {
        if (typeof owner === 'string' && owner) nearby.resetDiscovery();
      },
    )
    .catch((error: unknown) => {
      report(`Nearby: ${String(error)}`);
      return undefined;
    });
  return {
    port: nearby.port,
    stop: async () => {
      try {
        const unsubscribe = await leave;
        await unsubscribe?.();
      } finally {
        await nearby.stop();
      }
    },
  };
}
