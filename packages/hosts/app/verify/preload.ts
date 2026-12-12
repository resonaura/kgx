/* SPDX-License-Identifier: Apache-2.0. */
import { contextBridge, ipcRenderer } from 'electron';
import { exposeElectronAppHost } from '../src/electron/preload.js';

exposeElectronAppHost(contextBridge, ipcRenderer);
