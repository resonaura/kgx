/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { join } from 'node:path';
import { PhotosApp, photosMenus, PhotosSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { cacheFolder, photosFile, systemFolder } from '../../src/apps/folders.js';
import { mediaOf } from '../../src/host/media.js';
import { settingsFrom } from '../../src/host/settings.js';
import { shareMenus } from '../../src/host/menus.js';
import { isOwnPassword } from '../../src/lock/password.js';
import { printingOf } from '../../src/programs/printing.js';
import { openApple } from '../../src/services/apple/account.js';
import { openLinuxPhotoCache } from '../../src/services/photos/cache.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Photos: ${String(error)}`);

export default defineProgram({
  start: ({ host, desktop }) => {
    const { desk, over } = printingOf(host, desktop, report);
    const helper = systemFolder(process.env, 'dist/lock/pam');
    const { account: apple, stop: leaveApple } = openApple(process.env, report, {
      id: 'photos',
      wishes: settingsFrom(desktop, report),
    });
    const cache = openLinuxPhotoCache({ root: join(cacheFolder(process.env), 'photos') });
    const session = new PhotosSession({
      apple,
      cache,
      media: { ...mediaOf(host), print: desk.ask },
      store: openStore(photosFile(process.env), report),
      ...(helper ? { verify: (password: string) => isOwnPassword(helper, password) } : {}),
      onOpenInViewer: (path) => {
        host.registry.open('com.kazumigx.yuzuos.viewer', [path]).catch(report);
      },
    });
    const stop = shareMenus(
      host.applicationMenu,
      () => photosMenus(session),
      [session.state.subscribe],
      report,
    );
    return {
      render: (window) => over(window, <PhotosApp window={window} session={session} />),
      end: () => {
        stop();
        session.end();
        leaveApple();
        return Promise.resolve();
      },
    };
  },
});
