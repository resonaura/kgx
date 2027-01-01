/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import {
  dataBytes,
  MatrixTransport,
  MessagesApp,
  messagesMenus,
  MessagesSession,
  mimeOf,
  type MessageAttachment,
} from '@kgx/desktop/programs';
import { defineProgram, type ShownWindow } from '@kgx/yuzu-host/program';
import { messagesFile } from '../../src/apps/folders.js';
import { shareMenus } from '../../src/host/menus.js';
import { openYuzuKeyring } from '../../src/services/access/keyring.js';
import { openApple } from '../../src/services/apple/account.js';
import { openLink } from '../../src/services/links.js';
import {
  YuzuBluetoothSmsTransport,
  YuzuMsgdTransport,
} from '../../src/services/messages/native-transport.js';
import { openStore } from '../../src/services/store.js';

const report = (error: unknown): void => console.error(`Messages: ${String(error)}`);

const attachment = async (path: string, idx: number): Promise<MessageAttachment> => {
  const name = basename(path);
  const bytes = await readFile(path);
  const mime = mimeOf(name);
  return {
    id: `att-${Date.now()}-${idx}`,
    name,
    mime,
    size: bytes.length,
    data: `data:${mime};base64,${bytes.toString('base64')}`,
  };
};
export default defineProgram({
  start: async ({ host, windows }) => {
    const keyring = openYuzuKeyring({ env: process.env });
    const secretEntry = await keyring('yuzuos.messages', 'transports');
    const apple = openApple(process.env, report);

    // Real native Linux transports backed directly by `yuzu-msgd` (IDS/APNs + BlueZ obexd MAP SMS)
    // and open federated Matrix. Zero external CLI binaries, zero silent mocks on Linux.
    const msgd = new YuzuMsgdTransport(process.env, (msg) => report(msg));
    const sms = new YuzuBluetoothSmsTransport(msgd);

    const session = new MessagesSession(
      {
        store: openStore(messagesFile(process.env), report),
        appleAccount: {
          address: () => apple.account.state.state().address,
          signedIn: () => apple.account.state.state().step === 'in',
          openSettings: () => {
            void host.registry
              .open('com.kazumigx.yuzuos.settings', ['settings://apple'])
              .catch(report);
          },
          subscribe: (listener) => apple.account.state.subscribe(listener),
        },
        secrets: {
          get: () => secretEntry.getPassword(),
          set: async (value) => {
            if (value === null) await secretEntry.deleteCredential();
            else await secretEntry.setPassword(value);
          },
        },
        pickFiles: async (): Promise<readonly MessageAttachment[]> => {
          const paths = await host.dialogs.openPaths({
            files: true,
            multiple: true,
            prompt: 'Attach',
          });
          return Promise.all((paths ?? []).map(attachment));
        },
        saveFile: async (att) => {
          const path = await host.dialogs.savePath({
            title: 'Save Attachment',
            defaultName: basename(att.name.replaceAll('\\', '/')) || 'Attachment',
            defaultDirectory: host.fs.places.downloads,
          });
          if (!path) return;
          if (att.data) await writeFile(path, dataBytes(att.data));
          else if (att.url) {
            const res = await fetch(att.url);
            if (res.ok) await writeFile(path, new Uint8Array(await res.arrayBuffer()));
          }
        },
        openLink: (url) => openLink(url, report),
        startCall: async (chatId, video) => {
          const url = await msgd.startCall(chatId, video);
          openLink(url, report);
        },
      },
      [msgd, new MatrixTransport(), sms],
    );

    void msgd
      .connect()
      .then(() => session.start())
      .catch(report);

    let main: ShownWindow | null = null;
    const show = (): void => {
      if (main) return main.focus();
      main = windows.open({
        render: (space) => <MessagesApp window={space} session={session} />,
      });
      main.onClose(() => {
        main = null;
      });
    };

    const stopMenus = shareMenus(
      host.applicationMenu,
      () => messagesMenus(session),
      [session.state.subscribe],
      report,
    );

    return {
      open: (given) => {
        show();
        const paths = given.filter((one) => one.startsWith('/'));
        if (paths.length) {
          void Promise.all(paths.map(attachment)).then(
            (sharedFiles) => {
              session.startCompose();
              session.state.set((prev) => ({
                ...prev,
                sharedFiles: [...(prev.sharedFiles ?? []), ...sharedFiles],
              }));
            },
            (reason) => session.state.set((prev) => ({ ...prev, error: String(reason) })),
          );
          return;
        }
        const target = given.find((g) => /^(imessage|sms):/i.test(g));
        if (target) {
          const handle = decodeURIComponent(target.replace(/^(imessage|sms):\/?\/?/i, ''));
          if (handle) {
            const existing = session.state
              .state()
              .conversations.find((c) => c.id === `msgd:${handle}` || c.id === handle);
            if (existing) void session.selectChat(existing.id);
            else session.startCompose(handle);
          }
        }
      },
      end: async () => {
        stopMenus();
        session.dispose();
        apple.stop();
      },
    };
  },
});
