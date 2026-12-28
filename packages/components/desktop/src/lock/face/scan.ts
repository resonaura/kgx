/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { withCamera } from '../camera.js';
import type { BiometricAdapter, Verdict } from '../ports.js';
import { Challenge, unlockChallenge, enrollment, type Sample, type Security } from './challenge.js';
import { readFaces, saveFaces } from './vault.js';
import { createValue } from '../../core/value.js';

export interface FaceSettings {
  enabled: boolean;
  enrolled: number;
  automatic: boolean;
  security: Security;
  attention: boolean;
  device: string;
  hours: number;
  last: number;
  blocked: boolean;
}
export interface Progress {
  video?: HTMLVideoElement;
  message: string;
  progress: number;
}
const key = 'os.lockscreen.face.preferences.v1';
const defaults: FaceSettings = {
  enabled: false,
  enrolled: 0,
  automatic: true,
  security: 'balanced',
  attention: false,
  device: '',
  hours: 8,
  last: 0,
  blocked: false,
};
function load(): FaceSettings {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}');
    if (!data || typeof data !== 'object') return defaults;
    // Old profiles stored manual launch and lens tracking even when never configured.
    const modern = data.version === 2;
    return {
      ...defaults,
      enabled: data.enabled === true,
      enrolled: data.enrolled === 1 || data.enrolled === 2 ? data.enrolled : 0,
      automatic: !modern || data.automatic !== false,
      attention: modern && data.attention === true,
      security: data.security === 'strict' ? 'strict' : 'balanced',
      device: typeof data.device === 'string' ? data.device : '',
      hours: [1, 4, 8, 24].includes(data.hours) ? data.hours : defaults.hours,
      last: Number.isFinite(data.last) ? data.last : 0,
      blocked: data.blocked === true,
    };
  } catch {
    return defaults;
  }
}
function request(
  worker: Worker,
  data: ImageBitmap | null,
  signal: AbortSignal,
): Promise<Sample | null> {
  return new Promise((resolve, reject) => {
    const cancel = () => reject(new DOMException('Cancelled', 'AbortError'));
    signal.throwIfAborted();
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = ({ data: reply }) => {
      signal.removeEventListener('abort', cancel);
      if (reply.ok) resolve(reply.sample);
      else reject(new Error('Local inference failed'));
    };
    worker.onerror = () => {
      signal.removeEventListener('abort', cancel);
      reject(new Error('Face worker unavailable'));
    };
    worker.postMessage(data, data ? [data] : []);
  });
}
function waitVideoReady(video: HTMLVideoElement, signal: AbortSignal): Promise<void> {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0)
    return Promise.resolve();
  return new Promise((resolve, reject) => {
    const ready = () => video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0;
    const cleanup = () => {
      signal.removeEventListener('abort', onAbort);
      video.removeEventListener('loadeddata', onCheck);
      video.removeEventListener('canplay', onCheck);
      video.removeEventListener('resize', onCheck);
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException('Cancelled', 'AbortError'));
    };
    const onCheck = () => {
      if (!ready()) return;
      cleanup();
      resolve();
    };
    signal.throwIfAborted();
    signal.addEventListener('abort', onAbort, { once: true });
    video.addEventListener('loadeddata', onCheck);
    video.addEventListener('canplay', onCheck);
    video.addEventListener('resize', onCheck);
    onCheck();
  });
}
async function captureFrame(
  video: HTMLVideoElement,
  scratch: HTMLCanvasElement,
): Promise<ImageBitmap | null> {
  if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) return null;
  try {
    return await createImageBitmap(video);
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'InvalidStateError')) throw error;
    const w = video.videoWidth;
    const h = video.videoHeight;
    if (!w || !h) return null;
    if (scratch.width !== w) scratch.width = w;
    if (scratch.height !== h) scratch.height = h;
    const ctx = scratch.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, w, h);
    return createImageBitmap(scratch);
  }
}
export class WebFace implements BiometricAdapter {
  readonly factor = 'face';
  readonly settings = createValue<FaceSettings>(load());
  constructor(private readonly startWorker: () => Worker) {}
  get automatic() {
    return this.enabled && this.settings.state().automatic;
  }
  get enabled() {
    const p = this.settings.state();
    return p.enabled && p.enrolled > 0;
  }
  configure(change: Partial<FaceSettings>) {
    const next = { ...this.settings.state(), ...change };
    localStorage.setItem(key, JSON.stringify({ ...next, version: 2 }));
    this.settings.set(() => next);
  }
  async reset() {
    await saveFaces([]);
    this.configure(defaults);
  }
  async enroll(signal: AbortSignal, show: (p: Progress) => void, alternate: boolean) {
    const challenge = new Challenge(enrollment, [], false);
    const result = await this.run(challenge, signal, show, true);
    if (!result.ok) throw new Error(result.reason ?? 'Scan failed');
    const previous = alternate ? await readFaces() : [];
    signal.throwIfAborted();
    const templates = [...previous.slice(0, 1), challenge.captured];
    await saveFaces(templates);
    this.configure({ enabled: true, enrolled: templates.length, last: Date.now(), blocked: false });
  }
  async scan(signal: AbortSignal, show: (text: string, active: boolean) => void): Promise<Verdict> {
    const p = this.settings.state();
    if (!this.enabled) return { ok: false, unavailable: true, reason: 'Face Unlock is off' };
    if (p.blocked || Date.now() < p.last || Date.now() - p.last > p.hours * 3600000)
      return { ok: false, unavailable: true, reason: 'Your password is required' };
    const faces = (await readFaces()).flat();
    if (!faces.length) return { ok: false, unavailable: true, reason: 'Set up Face Unlock again' };
    return this.run(
      unlockChallenge(faces, p.attention, p.security),
      signal,
      (p) => show(p.message, !!p.video),
      false,
    );
  }
  private async run(
    challenge: Challenge,
    signal: AbortSignal,
    show: (progress: Progress) => void,
    setup: boolean,
  ): Promise<Verdict> {
    signal.throwIfAborted();
    const worker = this.startWorker();
    const life = new AbortController();
    const cancel = () => life.abort();
    const hidden = () => {
      if (document.hidden) cancel();
    };

    signal.addEventListener('abort', cancel, { once: true });
    document.addEventListener('visibilitychange', hidden);
    try {
      if (document.hidden) cancel();
      life.signal.throwIfAborted();
      show({ message: 'Opening camera…', progress: 0 });
      // Open the selected camera while the model worker initializes.
      const ready = request(worker, null, life.signal).then(
        () => true,
        () => false,
      );
      return await withCamera<Verdict>(
        life.signal,
        async (stream, stop, seen) => {
          const video = document.createElement('video');
          video.muted = true;
          video.playsInline = true;
          video.srcObject = stream;
          // WebKit can stall frame decoding on detached video elements; keep it off-screen while active.
          video.style.position = 'fixed';
          video.style.width = '1px';
          video.style.height = '1px';
          video.style.opacity = '0';
          video.style.pointerEvents = 'none';
          video.style.top = '-9999px';
          document.body?.appendChild(video);
          const scratch = document.createElement('canvas');
          const tell = (message: string) =>
            show({ video, message, progress: challenge.captured.length / challenge.steps.length });
          tell(setup ? 'Preparing local models…' : 'Checking face…');

          try {
            await video.play();
            await waitVideoReady(video, stop);
            if (!(await ready)) throw new Error('Inference unavailable');
            stop.throwIfAborted();
            seen();
            while (!stop.aborted) {
              if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
                await waitVideoReady(video, stop);
                continue;
              }
              const frame = await captureFrame(video, scratch);
              if (!frame) continue;
              if (stop.aborted) {
                frame.close();
                break;
              }
              const sample = await request(worker, frame, stop);
              stop.throwIfAborted();
              if (!sample) {
                challenge.resetSequence();
                tell(setup ? 'Center one face in the ring' : 'Looking for you…');
                continue;
              }
              seen();
              const result = challenge.accept(sample);
              if (result === 'done') return { ok: true };
              if (result === 'spoof')
                return { ok: false, reason: 'Liveness check failed', spoof: true };
              if (result === 'mismatch') return { ok: false, reason: 'Face not recognized' };
              tell(
                result === 'eyes'
                  ? 'Look at the screen'
                  : result === 'lighting'
                    ? 'Check lighting and glare'
                    : challenge.passive
                      ? 'Checking face…'
                      : challenge.cue === 'Center'
                        ? 'Look straight ahead'
                        : 'Turn ' + challenge.cue.toLowerCase(),
              );
            }
            return { ok: false, unavailable: true, reason: 'Scan stopped' };
          } finally {
            video.pause();
            video.srcObject = null;
            video.remove();
          }
        },
        this.settings.state().device,
        setup ? null : { absenceMs: 10000 },
      );
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      const reason =
        name === 'NotAllowedError'
          ? 'Camera access denied'
          : name === 'NotFoundError'
            ? 'No camera found'
            : name === 'NotReadableError'
              ? 'Camera busy or unavailable'
              : name === 'AbortError'
                ? life.signal.aborted
                  ? 'Scan stopped'
                  : 'No face detected'
                : 'Camera or local inference unavailable';
      return { ok: false, unavailable: true, reason };
    } finally {
      document.removeEventListener('visibilitychange', hidden);
      signal.removeEventListener('abort', cancel);

      cancel();
      worker.terminate();
    }
  }
}
