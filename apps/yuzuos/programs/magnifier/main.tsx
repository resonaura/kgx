/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { randomUUID } from 'node:crypto';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { createTextReader, openOptics } from '@kgx/desktop';
import { MagnifierApp, magnifierMenus, MagnifierSession } from '@kgx/desktop/programs';
import { defineProgram } from '@kgx/yuzu-host/program';
import { magnifierFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { appIdOf } from '../../src/programs/names.js';
import { camerasHere } from '../../src/services/optics/cameras.js';
import { signDrawer } from '../../src/services/optics/signs.js';
import { askPermission, reportPrivacyActivity } from '../../src/services/privacy/ask.js';
import { startScreen } from '../../src/services/screen/start.js';
import { speechOn } from '../../src/services/speech/index.js';
import { openStore } from '../../src/services/store.js';
import { commandOf } from '../../src/services/voice/run.js';

const SELF = { id: 'com.kazumigx.yuzuos.magnifier', name: 'Magnifier' };
const report = (error: unknown): void => console.error(`Magnifier: ${String(error)}`);

export default defineProgram({
  start: async ({ host }) => {
    const { env } = process;
    const [ffmpeg, speech] = await Promise.all([commandOf('ffmpeg', env), speechOn(env, report)]);
    const allowed = () => askPermission('camera', SELF, env, host.ipc);
    const optics = openOptics(startScreen(report), camerasHere({ env, ffmpeg, allowed, report }));
    const syncCameraActivity = (): void => {
      const { open, phase } = optics.state();
      const live = open !== null && open !== 'screen' && phase === 'live';
      reportPrivacyActivity(host.ipc, { kind: 'camera', active: live, app: SELF });
    };
    const stopCameraActivity = optics.subscribe(syncCameraActivity);
    // The window opens with the camera, so that it has to be known by then.
    await optics.refresh().catch(report);
    syncCameraActivity();
    const session = new MagnifierSession(
      {
        optics,
        text: createTextReader(signDrawer()),
        ...(speech ? { speech } : {}),
        files: {
          write: async (name, bytes) => {
            const wanted = join(host.fs.places.pictures, name);
            // Two in one second would have the same name.
            const taken = await access(wanted).then(
              () => true,
              () => false,
            );
            const path = taken
              ? wanted.replace(/(?=\.png$)/, ` ${randomUUID().slice(0, 4)}`)
              : wanted;
            await host.fs.write(path, bytes);
            return path;
          },
          read: (path) => host.fs.read(path).catch(() => null),
          open: (path) => void host.registry.open(appIdOf('viewer'), [path]).catch(report),
        },
        copy: (text) => void host.clipboard.writeText(text).catch(report),
        language: () => Intl.DateTimeFormat().resolvedOptions().locale,
        now: Date.now,
      },
      openStore(magnifierFile(env), report),
    );
    const stop = shareMenus(
      host.applicationMenu,
      () => magnifierMenus(session),
      [
        session.look.subscribe,
        session.view.subscribe,
        session.optics.subscribe,
        session.reader.state.subscribe,
      ],
      report,
    );
    return {
      render: (window) => <MagnifierApp window={window} session={session} />,
      end: async () => {
        stopCameraActivity();
        reportPrivacyActivity(host.ipc, { kind: 'camera', active: false, app: SELF });
        stop();
        speech?.stop();
        optics.close();
      },
    };
  },
});
