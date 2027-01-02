/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import * as React from 'react';
import { MusicApp, musicMenus, MusicSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { musicFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { appIdOf } from '../../src/programs/names.js';
import { createNativeMusicBackend } from '../../src/services/music/daemon-backend.js';
import { askPermission } from '../../src/services/privacy/ask.js';

const report = (error: unknown): void => console.error(`Music: ${String(error)}`);

function openUrlInBrowser(url: string): void {
  try {
    const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
    child.unref();
  } catch (err) {
    report(err);
  }
}

function localFileStore(path: string) {
  return {
    load: (): string | null => {
      try {
        return existsSync(path) ? readFileSync(path, 'utf8') : null;
      } catch {
        return null;
      }
    },
    save: (data: string): void => {
      try {
        mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
        writeFileSync(path, data, 'utf8');
      } catch (err) {
        report(err);
      }
    },
  };
}

export default defineProgram({
  start: async ({ host, files }) => {
    // Real Linux runtime binds directly to live yuzu-musicd (PipeWire + Symphonia + librespot +
    // rsnra.link + local lofty + OpenSubsonic + Jellyfin + MPRIS2). Zero mocks on Linux.
    const backend = createNativeMusicBackend(process.env, report);
    const session = new MusicSession(backend, {
      store: localFileStore(musicFile(process.env)),
      openLink: openUrlInBrowser,
      pickMusicFolder: async () => {
        const allowed = await askPermission(
          'files-and-folders',
          { id: appIdOf('music'), name: 'Music' },
          process.env,
          host.ipc,
        );
        if (!allowed) return null;
        const chosen = await host.dialogs.openPaths({
          files: false,
          directories: true,
          multiple: false,
          prompt: 'Choose Music Library Folder',
        });
        return chosen?.[0] ?? null;
      },
    });

    const handleFiles = (incoming: readonly string[]): void => {
      const audio = incoming.find((f) =>
        /\.(flac|m4a|alac|wav|aiff|aif|mp3|ogg|opus|aac)$/i.test(f),
      );
      if (audio) {
        void backend.openLocalFile(audio).catch(report);
      }
    };

    const stopMenus = shareMenus(
      host.applicationMenu,
      () => musicMenus(session),
      [session.state.subscribe],
      report,
    );

    if (files.length > 0) handleFiles(files);

    return {
      render: (space) => <MusicApp window={space} session={session} />,
      open: (opened) => handleFiles(opened),
      end: async () => {
        stopMenus();
        session.dispose();
      },
    };
  },
});
