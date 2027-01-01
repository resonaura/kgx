/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { unrefTimer } from '../notes/library/sync-helpers.js';
import {
  deleteAppleVoiceMemo,
  downloadAppleVoiceMemo,
  listAppleVoiceMemos,
  renameAppleVoiceMemo,
  uploadAppleVoiceMemo,
  type AppleAccount,
  type AppleVoiceMemoItem,
} from '../sync/index.js';
import type { VoiceHost } from './host.js';
import type { VoiceStore } from './library/store.js';
import { PLAIN, type Recording } from './library/types.js';
import { decodeWav, encodeWav } from './sound/wav.js';

const POLL_MS = 60_000;
export const VOICE_ICLOUD_PREFIX = 'icloud-voice-';
const safeVoiceId = (docwsid: string): string =>
  `${VOICE_ICLOUD_PREFIX}${docwsid.replace(/[^A-Za-z0-9_-]/g, '_')}`;

/**
 * Two-way iCloud Drive (`Voice Memos` folder) bridge for YuzuOS Voice Memos:
 * pulls `.m4a`/`.wav`/`.mp3` memos from iCloud Drive into `VoiceStore` and uploads
 * new/edited recordings automatically whenever the system Apple Account is signed in.
 */
export class VoiceICloudBridge {
  private folderId: string | null = null;
  private remoteMeta = new Map<string, AppleVoiceMemoItem>();
  private uploadedIds = new Set<string>();
  private pollTimer: ReturnType<typeof setInterval> | undefined;
  private unfollow: (() => void) | undefined;
  private pulling: Promise<void> | undefined;

  constructor(
    private readonly store: VoiceStore,
    private readonly host: Pick<VoiceHost, 'files' | 'm4a' | 'decodeAudio'>,
    private readonly apple: AppleAccount,
  ) {}

  isConnected(): boolean {
    return Boolean(
      this.apple.has('drivews') &&
        this.apple.has('docws') &&
        this.apple.state.state().step === 'in',
    );
  }

  start(): () => void {
    this.unfollow = this.apple.follow((address) => {
      this.stopPoll();
      if (!address) return;
      void this.pull();
      this.pollTimer = setInterval(() => void this.pull(), POLL_MS);
      unrefTimer(this.pollTimer);
    });
    return () => this.stop();
  }

  private stopPoll(): void {
    if (this.pollTimer !== undefined) {
      clearInterval(this.pollTimer);
      this.pollTimer = undefined;
    }
  }

  stop(): void {
    this.stopPoll();
    this.unfollow?.();
    this.unfollow = undefined;
  }

  pull(): Promise<void> {
    this.pulling ??= this.runPull().finally(() => {
      this.pulling = undefined;
    });
    return this.pulling;
  }

  private async runPull(): Promise<void> {
    if (!this.isConnected()) return;
    try {
      const { folderId, items } = await listAppleVoiceMemos(this.apple);
      if (folderId) this.folderId = folderId;
      for (const item of items) {
        const localId = safeVoiceId(item.docwsid);
        this.remoteMeta.set(localId, item);
        const existing = this.store.state().recordings.find((r) => r.id === localId);
        if (existing) {
          if (existing.name !== item.title && existing.deleted === null) {
            this.store.set((lib) => ({
              ...lib,
              recordings: lib.recordings.map((r) =>
                r.id === localId ? { ...r, name: item.title } : r,
              ),
            }));
          }
          continue;
        }
        const raw = await downloadAppleVoiceMemo(this.apple, item).catch(() => null);
        if (!raw || raw.byteLength === 0) continue;
        const sound =
          decodeWav(raw) ?? (await this.host.decodeAudio?.(raw, item.name).catch(() => null));
        if (!sound) continue;
        await this.host.files.write(localId, encodeWav(sound));
        const recording: Recording = {
          id: localId,
          name: item.title,
          made: item.created || item.modified || Date.now(),
          seconds: sound.samples.length / sound.rate,
          folder: null,
          favorite: false,
          deleted: null,
          words: null,
          listening: PLAIN,
        };
        this.store.set((lib) =>
          lib.recordings.some((r) => r.id === localId)
            ? lib
            : {
                ...lib,
                recordings: [recording, ...lib.recordings].toSorted((a, b) => b.made - a.made),
              },
        );
      }
    } catch (error) {
      console.error(
        `Voice Memos iCloud pull failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /** Uploads a newly finished or edited recording straight into `iCloud Drive/Voice Memos`. */
  async push(id: string): Promise<void> {
    if (!this.isConnected() || this.uploadedIds.has(id)) return;
    const recording = this.store.state().recordings.find((r) => r.id === id);
    if (!recording || recording.deleted !== null) return;
    const wavBytes = await this.host.files.read(id).catch(() => null);
    if (!wavBytes) return;
    const sound = decodeWav(wavBytes);
    if (!sound) return;
    this.uploadedIds.add(id);
    try {
      let payload = wavBytes;
      let ext = 'wav';
      let mime = 'audio/wav';
      if (this.host.m4a) {
        const m4a = await this.host.m4a(sound, recording.name).catch(() => null);
        if (m4a && m4a.byteLength > 0) {
          payload = m4a;
          ext = 'm4a';
          mime = 'audio/mp4';
        }
      }
      const uploaded = await uploadAppleVoiceMemo(
        this.apple,
        `${recording.name}.${ext}`,
        payload,
        mime,
        this.folderId,
      );
      if (uploaded) {
        this.folderId = uploaded.folderId;
        this.remoteMeta.set(id, {
          drivewsid: uploaded.drivewsid,
          docwsid: uploaded.documentId,
          zone: 'com.apple.CloudDocs',
          name: `${recording.name}.${ext}`,
          title: recording.name,
          modified: Date.now(),
          created: recording.made,
          size: payload.byteLength,
        });
      }
    } catch (error) {
      this.uploadedIds.delete(id);
      console.error(
        `Voice Memos iCloud upload failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  rename(id: string, nextTitle: string): void {
    const meta = this.remoteMeta.get(id);
    if (!meta || !this.isConnected()) return;
    const ext = meta.name.includes('.') ? meta.name.slice(meta.name.lastIndexOf('.')) : '.m4a';
    const nextFilename = `${nextTitle}${ext}`;
    void renameAppleVoiceMemo(this.apple, meta, nextFilename)
      .then(() => {
        this.remoteMeta.set(id, { ...meta, name: nextFilename, title: nextTitle });
      })
      .catch(() => undefined);
  }

  remove(id: string): void {
    const meta = this.remoteMeta.get(id);
    if (!meta || !this.isConnected()) return;
    this.remoteMeta.delete(id);
    void deleteAppleVoiceMemo(this.apple, meta).catch(() => undefined);
  }
}
