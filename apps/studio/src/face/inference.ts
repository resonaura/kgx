/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openModels, type Output } from './models.js';

const root = new URL('/face/', self.location.origin).href;

interface Detection {
  x: number;
  y: number;
  w: number;
  h: number;
  score: number;
  points: number[];
}

function detect(out: Output) {
  const faces: Detection[] = [];
  for (const stride of [8, 16, 32]) {
    const cls = out['cls_' + stride].data,
      obj = out['obj_' + stride].data;
    const boxes = out['bbox_' + stride].data,
      points = out['kps_' + stride].data;
    const cols = 640 / stride;
    for (let i = 0; i < cls.length; i++) {
      const score = Math.sqrt(cls[i] * obj[i]);
      if (!(score > 0.8)) continue;
      const col = i % cols,
        row = Math.floor(i / cols);
      const x = (col + boxes[i * 4]) * stride,
        y = (row + boxes[i * 4 + 1]) * stride;
      const w = Math.exp(boxes[i * 4 + 2]) * stride,
        h = Math.exp(boxes[i * 4 + 3]) * stride;
      faces.push({
        x,
        y,
        w,
        h,
        score,
        points: Array.from(
          points.subarray(10 * i, 10 * i + 10),
          (v, k) => (v + (k % 2 ? row : col)) * stride,
        ),
      });
    }
  }
  faces.sort((a, b) => b.score - a.score);
  const main = faces[0];
  if (
    !main ||
    main.w < 90 ||
    main.h > 505 ||
    faces.some((f) => Math.hypot(f.x - main.x, f.y - main.y) > main.w * 0.55)
  )
    return;
  return main;
}
const context = (size: number) => {
  const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas unavailable');
  return ctx;
};
const frame = context(640),
  meshCrop = context(256),
  aligned = context(112),
  padCrop = context(80);
function pixels(ctx: OffscreenCanvasRenderingContext2D, mode: 'rgb' | 'bgr' | 'mesh') {
  const n = ctx.canvas.width,
    total = n * n;
  const bytes = ctx.getImageData(0, 0, n, n).data;
  const data = new Float32Array(total * 3);
  for (let i = 0; i < total; i++)
    for (let c = 0; c < 3; c++) {
      if (mode === 'mesh') data[i * 3 + c] = bytes[i * 4 + c] / 255;
      else data[c * total + i] = bytes[i * 4 + (mode === 'rgb' ? c : 2 - c)];
    }
  return data;
}
function region(ctx: OffscreenCanvasRenderingContext2D, face: Detection, w: number, h: number) {
  const n = ctx.canvas.width;
  const x = Math.max(0, Math.min(640 - w, face.x - w / 2)),
    y = Math.max(0, Math.min(640 - h, face.y - h / 2));
  ctx.drawImage(frame.canvas, x, y, w, h, 0, 0, n, n);
}

// Least-squares similarity mapping of eyes, nose and lip corners to the SFace crop.
function align(source: number[]) {
  const target = [
    38.2946, 51.6963, 73.5318, 51.5014, 56.0252, 71.7366, 41.5493, 92.3655, 70.7299, 92.2041,
  ];
  const center = (p: number[], k: number) => (p[k] + p[k + 2] + p[k + 4] + p[k + 6] + p[k + 8]) / 5;
  const x = center(source, 0),
    y = center(source, 1),
    u = center(target, 0),
    v = center(target, 1);
  let norm = 0,
    a = 0,
    b = 0;
  for (let i = 0; i < 10; i += 2) {
    const dx = source[i] - x,
      dy = source[i + 1] - y,
      du = target[i] - u,
      dv = target[i + 1] - v;
    norm += dx * dx + dy * dy;
    a += dx * du + dy * dv;
    b += dx * dv - dy * du;
  }
  if (!(norm > 1)) throw new Error('Degenerate landmarks');
  a /= norm;
  b /= norm;
  aligned.clearRect(0, 0, 112, 112);
  aligned.setTransform(a, b, -b, a, u - a * x + b * y, v - b * x - a * y);
  aligned.drawImage(frame.canvas, 0, 0);
  aligned.resetTransform();
}
async function inspect(models: Awaited<ReturnType<typeof openModels>>, bitmap: ImageBitmap) {
  const size = Math.min(bitmap.width, bitmap.height);
  frame.drawImage(
    bitmap,
    (bitmap.width - size) / 2,
    (bitmap.height - size) / 2,
    size,
    size,
    0,
    0,
    640,
    640,
  );
  const { run, yunet, mesh, pad, sface } = models;
  const face = detect(await run(yunet, pixels(frame, 'bgr'), [1, 3, 640, 640]));
  if (!face) return null;
  const side = Math.min(640, Math.max(face.w, face.h) * 1.4);
  region(meshCrop, face, side, side);
  const landmarks = await run(mesh, pixels(meshCrop, 'mesh'), [1, 256, 256, 3]);
  if (!(landmarks.Identity_1.data[0] > 2)) return null;
  const points = landmarks.Identity.data;
  let live = 1;
  for (const scale of [2.7, 2]) {
    const factor = Math.min(scale, 639 / Math.max(face.w, face.h));
    region(padCrop, face, face.w * factor, face.h * factor);
    const scores = (await run(pad, pixels(padCrop, 'bgr'), [1, 3, 80, 80])).output.data;
    // MiniVision's original test.py identifies class 1 as bona fide.
    const probability = 1 / (1 + Math.exp(scores[0] - scores[1]) + Math.exp(scores[2] - scores[1]));
    live = Math.min(live, probability);
  }
  align(face.points);
  const embedding = (await run(sface, pixels(aligned, 'rgb'), [1, 3, 112, 112])).fc1.data;
  return { points, embedding, live };
}
let ready: ReturnType<typeof openModels> | undefined;
self.onmessage = async ({ data }: MessageEvent<ImageBitmap | null>) => {
  try {
    const models = await (ready ??= openModels(root).catch((error) => {
      ready = undefined;
      throw error;
    }));
    const sample = data ? await inspect(models, data) : null;
    self.postMessage({ ok: true, sample });
  } catch (error) {
    console.error('[face-inference]', error);
    self.postMessage({ ok: false });
  } finally {
    data?.close();
  }
};
