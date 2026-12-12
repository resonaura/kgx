/* SPDX-License-Identifier: Apache-2.0. */
import type { ContextBridge, IpcRenderer } from 'electron';
import {
  electronAppChannels,
  type ElectronAppBridge,
  type ElectronAppChannels,
} from './protocol.js';
export {
  electronAppChannels,
  type ElectronAppBridge,
  type ElectronAppChannels,
} from './protocol.js';

/** Bundle into the sandboxed preload. The page receives no ipcRenderer or event objects. */
export function createElectronAppBridge(
  ipc: Pick<IpcRenderer, 'invoke' | 'on' | 'removeListener'>,
  channels: ElectronAppChannels = electronAppChannels(),
): ElectronAppBridge {
  return {
    describe: () => ipc.invoke(channels.describe),
    invoke: (request) => ipc.invoke(channels.invoke, request),
    onEvent(listener) {
      const receive = (_: unknown, value: Parameters<typeof listener>[0]) => listener(value);
      ipc.on(channels.event, receive);
      return () => {
        ipc.removeListener(channels.event, receive);
      };
    },
  };
}

export function exposeElectronAppHost(
  context: Pick<ContextBridge, 'exposeInMainWorld'>,
  ipc: Pick<IpcRenderer, 'invoke' | 'on' | 'removeListener'>,
  key = 'kgxApp',
  channels?: ElectronAppChannels,
): void {
  context.exposeInMainWorld(key, createElectronAppBridge(ipc, channels));
}
