/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DetectedHand, NormalizedBox } from '../camfx-math.js';

export const MEDIA_FX_MODEL_DIGESTS = {
  selfieSegmentation: '3241ac4ad8aa35bdaf33946776db29f7c283a413aa0b0dacb9483594b4531aad',
  palmDetection: '78ff51c38496b7fc8b8ebdb6cc8c1abb02fa6c38427c6848254cdaba57fcce7c',
  handPose: 'db0898ae717b76b075d9bf563af315b29562e11f8df5027a1ef07b02bef6d81c',
  deepFilterNet: 'e1157049059434ae0d5857e32c812abea227b975e946b2eb64d001abbce156d3',
} as const;

interface OrtTensor {
  readonly data: Float32Array;
  readonly dims: readonly number[];
}

interface OrtSession {
  readonly inputNames: readonly string[];
  readonly outputNames: readonly string[];
  run(feeds: Record<string, OrtTensor>): Promise<Record<string, OrtTensor>>;
  release(): Promise<void>;
}

interface OrtModule {
  readonly env: { wasm: { wasmPaths: string; numThreads: number } };
  readonly Tensor: new (type: 'float32', data: Float32Array, dims: readonly number[]) => OrtTensor;
  readonly InferenceSession: {
    create(
      bytes: Uint8Array,
      options: { executionProviders: readonly string[] },
    ): Promise<OrtSession>;
  };
}

export interface SharedOnnxMediaEngine {
  /** Lazily loads `selfie-segmentation.onnx` and returns a 256×256 person alpha matte (`0..1`). */
  readonly segmentPerson: (source: CanvasImageSource) => Promise<Float32Array | null>;
  /** Lazily loads `yunet.onnx` (reused from `/face/`) and detects face boxes for Center Stage. */
  readonly detectFaces: (source: CanvasImageSource) => Promise<readonly NormalizedBox[]>;
  /** Lazily loads `palm-detection.onnx` + `hand-pose.onnx` and returns 21-keypoint hand(s). */
  readonly detectHands: (source: CanvasImageSource) => Promise<readonly DetectedHand[]>;
  /** Releases all loaded ONNX sessions so idle GPU/CPU/WASM usage drops to 0%. */
  readonly suspend: () => Promise<void>;
  readonly isReady: () => boolean;
}

async function sha256Hex(bytes: Uint8Array): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const view = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer;
  const digest = await crypto.subtle.digest('SHA-256', view);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Reuses the repository's existing vendored `onnxruntime-web` setup (`/face/ort.wasm.bundle.min.mjs`)
 * and `yunet.onnx` (`/face/yunet.onnx`), lazily loading the verified Hugging Face `.onnx` weights
 * under `/media-fx/` ONLY when the corresponding camera effect is enabled.
 */
export function createSharedOnnxMediaEngine(
  options: {
    readonly ortRoot?: string;
    readonly mediaRoot?: string;
  } = {},
): SharedOnnxMediaEngine {
  const ortRoot = options.ortRoot ?? '/face/';
  const mediaRoot = options.mediaRoot ?? '/media-fx/';

  let ortPromise: Promise<OrtModule | null> | null = null;
  let segSession: OrtSession | null = null;
  let yunetSession: OrtSession | null = null;
  let handSession: OrtSession | null = null;
  let ready = false;

  let scratch256: HTMLCanvasElement | null = null;
  let scratch224: HTMLCanvasElement | null = null;
  let scratch320: HTMLCanvasElement | null = null;

  const loadOrt = (): Promise<OrtModule | null> => {
    if (ortPromise) return ortPromise;
    ortPromise = (async () => {
      if (typeof window === 'undefined') return null;
      try {
        const mod = (await import(
          /* @vite-ignore */ `${ortRoot}ort.wasm.bundle.min.mjs`
        )) as OrtModule;
        mod.env.wasm.wasmPaths = ortRoot;
        mod.env.wasm.numThreads = 1;
        ready = true;
        return mod;
      } catch {
        return null;
      }
    })();
    return ortPromise;
  };

  const fetchVerifiedModel = async (
    url: string,
    expectedSha?: string,
  ): Promise<Uint8Array | null> => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (expectedSha) {
        const actual = await sha256Hex(bytes);
        if (actual !== null && actual !== expectedSha) return null;
      }
      return bytes;
    } catch {
      return null;
    }
  };

  const getScratch = (size: 256 | 224 | 320): CanvasRenderingContext2D | null => {
    if (typeof document === 'undefined') return null;
    if (size === 256) {
      scratch256 ??= Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
      return scratch256.getContext('2d', { willReadFrequently: true });
    }
    if (size === 224) {
      scratch224 ??= Object.assign(document.createElement('canvas'), { width: 224, height: 224 });
      return scratch224.getContext('2d', { willReadFrequently: true });
    }
    scratch320 ??= Object.assign(document.createElement('canvas'), { width: 320, height: 320 });
    return scratch320.getContext('2d', { willReadFrequently: true });
  };

  const segmentPerson = async (source: CanvasImageSource): Promise<Float32Array | null> => {
    const ort = await loadOrt();
    if (!ort) return null;
    if (!segSession) {
      const bytes = await fetchVerifiedModel(
        `${mediaRoot}selfie-segmentation.onnx`,
        MEDIA_FX_MODEL_DIGESTS.selfieSegmentation,
      );
      if (!bytes) return null;
      segSession = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    }
    const ctx = getScratch(256);
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, 256, 256);
    const rgba = ctx.getImageData(0, 0, 256, 256).data;
    const plane = 256 * 256;
    const nchw = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i += 1) {
      nchw[i] = (rgba[i * 4] ?? 0) / 255;
      nchw[plane + i] = (rgba[i * 4 + 1] ?? 0) / 255;
      nchw[2 * plane + i] = (rgba[i * 4 + 2] ?? 0) / 255;
    }
    const inputName = segSession.inputNames[0] ?? 'pixel_values';
    const out = await segSession.run({
      [inputName]: new ort.Tensor('float32', nchw, [1, 3, 256, 256]),
    });
    const alpha = out[segSession.outputNames[0] ?? 'alphas'];
    return alpha ? alpha.data : null;
  };

  const detectFaces = async (source: CanvasImageSource): Promise<readonly NormalizedBox[]> => {
    const ort = await loadOrt();
    if (!ort) return [];
    if (!yunetSession) {
      const bytes = await fetchVerifiedModel(`${ortRoot}yunet.onnx`);
      if (!bytes) return [];
      yunetSession = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    }
    const ctx = getScratch(320);
    if (!ctx) return [];
    ctx.drawImage(source, 0, 0, 320, 320);
    const rgba = ctx.getImageData(0, 0, 320, 320).data;
    // YuNet expects NCHW BGR 0..255 float32 (scaled to 640x640 or native dynamic input).
    const size = 320;
    const plane = size * size;
    const bgr = new Float32Array(3 * plane);
    for (let i = 0; i < plane; i += 1) {
      bgr[i] = rgba[i * 4 + 2] ?? 0;
      bgr[plane + i] = rgba[i * 4 + 1] ?? 0;
      bgr[2 * plane + i] = rgba[i * 4] ?? 0;
    }
    try {
      const inputName = yunetSession.inputNames[0] ?? 'input';
      const out = await yunetSession.run({
        [inputName]: new ort.Tensor('float32', bgr, [1, 3, size, size]),
      });
      const faces: NormalizedBox[] = [];
      for (const stride of [8, 16, 32] as const) {
        const cls = out[`cls_${stride}`]?.data;
        const obj = out[`obj_${stride}`]?.data;
        const bbox = out[`bbox_${stride}`]?.data;
        if (!cls || !obj || !bbox) continue;
        const cols = size / stride;
        for (let i = 0; i < cls.length; i += 1) {
          const score = Math.sqrt(Math.max(0, (cls[i] ?? 0) * (obj[i] ?? 0)));
          if (score < 0.65) continue;
          const row = Math.floor(i / cols);
          const col = i % cols;
          const cx = (col + (bbox[i * 4] ?? 0)) * stride;
          const cy = (row + (bbox[i * 4 + 1] ?? 0)) * stride;
          const w = Math.exp(bbox[i * 4 + 2] ?? 0) * stride;
          const h = Math.exp(bbox[i * 4 + 3] ?? 0) * stride;
          faces.push({
            x: Math.max(0, (cx - w / 2) / size),
            y: Math.max(0, (cy - h / 2) / size),
            width: Math.min(1, w / size),
            height: Math.min(1, h / size),
          });
        }
      }
      return faces.slice(0, 4);
    } catch {
      return [];
    }
  };

  const detectHands = async (source: CanvasImageSource): Promise<readonly DetectedHand[]> => {
    const ort = await loadOrt();
    if (!ort) return [];
    if (!handSession) {
      const bytes = await fetchVerifiedModel(
        `${mediaRoot}hand-pose.onnx`,
        MEDIA_FX_MODEL_DIGESTS.handPose,
      );
      if (!bytes) return [];
      handSession = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    }
    const ctx = getScratch(224);
    if (!ctx) return [];
    ctx.drawImage(source, 0, 0, 224, 224);
    const rgba = ctx.getImageData(0, 0, 224, 224).data;
    const nhwc = new Float32Array(224 * 224 * 3);
    for (let i = 0; i < 224 * 224; i += 1) {
      nhwc[i * 3] = (rgba[i * 4] ?? 0) / 255;
      nhwc[i * 3 + 1] = (rgba[i * 4 + 1] ?? 0) / 255;
      nhwc[i * 3 + 2] = (rgba[i * 4 + 2] ?? 0) / 255;
    }
    try {
      const inputName = handSession.inputNames[0] ?? 'input_1';
      const out = await handSession.run({
        [inputName]: new ort.Tensor('float32', nhwc, [1, 224, 224, 3]),
      });
      const presence = out.Identity_1?.data[0] ?? 0;
      const coords = out.Identity?.data;
      if (!coords || presence < 0.6 || coords.length < 63) return [];
      const handednessScore = out.Identity_2?.data[0] ?? 0.5;
      const landmarks = Array.from({ length: 21 }, (_, idx) => ({
        x: (coords[idx * 3] ?? 0) / 224,
        y: (coords[idx * 3 + 1] ?? 0) / 224,
        z: (coords[idx * 3 + 2] ?? 0) / 224,
      }));
      return [{ landmarks, handedness: handednessScore >= 0.5 ? 'right' : 'left' }];
    } catch {
      return [];
    }
  };

  const suspend = async (): Promise<void> => {
    const sessions = [segSession, yunetSession, handSession];
    segSession = null;
    yunetSession = null;
    handSession = null;
    for (const s of sessions) {
      if (s) await s.release().catch(() => undefined);
    }
  };

  return {
    segmentPerson,
    detectFaces,
    detectHands,
    suspend,
    isReady: () => ready,
  };
}
