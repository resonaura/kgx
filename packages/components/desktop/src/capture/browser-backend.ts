/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import {
  captureFilename,
  type CaptureArtifact,
  type CaptureAudioDevice,
  type CaptureBackend,
  type CaptureImageRequest,
  type CaptureRecordingRequest,
  type CaptureRect,
  type CaptureSessionHandle,
} from './types.js';

export interface BrowserCaptureBackendOptions {
  /** Writes captured PNG/WebM bytes into the desktop VFS (Desktop/Documents/custom folder). */
  readonly writeFile?: (path: string, bytes: Uint8Array) => Promise<void>;
  readonly deleteFile?: (path: string) => Promise<void>;
  readonly revealInFiles?: (path: string) => void;
  readonly pickFolder?: () => Promise<string | null>;
  readonly places?: {
    readonly desktop: string;
    readonly documents: string;
  };
}

let artifactSeq = 1;
const nextArtifactId = (): string => `cap-${Date.now().toString(36)}-${artifactSeq++}`;

function findMainDesktopCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const canvases = [...document.querySelectorAll('canvas')];
  if (canvases.length === 0) return null;
  // Pick the largest visible viewport canvas (the KGX WASM engine surface when in WASM mode).
  let best: HTMLCanvasElement | null = null;
  let bestArea = 0;
  for (const c of canvases) {
    const rect = c.getBoundingClientRect();
    const area = rect.width * rect.height;
    if (area > bestArea && rect.width >= 320 && rect.height >= 200) {
      best = c;
      bestArea = area;
    }
  }
  return best;
}

function cropCanvasToPng(
  source: HTMLCanvasElement | HTMLVideoElement,
  sourceWidth: number,
  sourceHeight: number,
  rect?: CaptureRect,
): Promise<{
  readonly bytes: Uint8Array;
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}> {
  const winW = typeof window !== 'undefined' ? Math.max(1, window.innerWidth) : sourceWidth;
  const winH = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : sourceHeight;
  const scaleX = sourceWidth / winW;
  const scaleY = sourceHeight / winH;

  const sx = rect ? Math.max(0, Math.round(rect.x * scaleX)) : 0;
  const sy = rect ? Math.max(0, Math.round(rect.y * scaleY)) : 0;
  const sw = rect
    ? Math.max(1, Math.min(sourceWidth - sx, Math.round(rect.width * scaleX)))
    : sourceWidth;
  const sh = rect
    ? Math.max(1, Math.min(sourceHeight - sy, Math.round(rect.height * scaleY)))
    : sourceHeight;

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  const dataUrl = out.toDataURL('image/png');
  return new Promise((resolve) => {
    out.toBlob((blob) => {
      if (!blob) {
        resolve({ bytes: new Uint8Array(), dataUrl, width: sw, height: sh });
        return;
      }
      void blob
        .arrayBuffer()
        .then((buf) => resolve({ bytes: new Uint8Array(buf), dataUrl, width: sw, height: sh }));
    }, 'image/png');
  });
}

function renderFallbackSnapshot(rect?: CaptureRect): Promise<{
  readonly bytes: Uint8Array;
  readonly dataUrl: string;
  readonly width: number;
  readonly height: number;
}> {
  const width = Math.max(
    1,
    Math.round(rect?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280)),
  );
  const height = Math.max(
    1,
    Math.round(rect?.height ?? (typeof window !== 'undefined' ? window.innerHeight : 800)),
  );
  if (typeof document === 'undefined') {
    return Promise.resolve({ bytes: new Uint8Array(), dataUrl: '', width, height });
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, '#142338');
    grad.addColorStop(1, '#263a54');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    ctx.fillText('YuzuOS Capture Snapshot', 24, 42);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '13px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${width} × ${height} · ${new Date().toLocaleTimeString()}`, 24, 66);
  }
  const dataUrl = canvas.toDataURL('image/png');
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve({ bytes: new Uint8Array(), dataUrl, width, height });
        return;
      }
      void blob
        .arrayBuffer()
        .then((buf) => resolve({ bytes: new Uint8Array(buf), dataUrl, width, height }));
    }, 'image/png');
  });
}

function pickRecorderMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'video/webm';
}

/**
 * Browser Testbench `CaptureBackend` supporting BOTH KGX WASM canvas rendering and DOM mode:
 * - Instant WASM canvas screenshots and live cropped `captureStream` recordings (zero permission nag)
 * - `navigator.mediaDevices.getDisplayMedia()` + `MediaRecorder` fallback in DOM mode
 * - Microphone enumeration and Web Audio mixing
 * - Direct VFS save to `Desktop/` or `Documents/` and Clipboard image copy.
 */
export function createBrowserCaptureBackend(
  options: BrowserCaptureBackendOptions = {},
): CaptureBackend {
  const desktopDir = options.places?.desktop ?? '/home/yuzu/Desktop';
  const documentsDir = options.places?.documents ?? '/home/yuzu/Documents';

  return {
    name: 'browser',

    async enumerateAudioInputs(): Promise<readonly CaptureAudioDevice[]> {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
        return [];
      }
      try {
        const list = await navigator.mediaDevices.enumerateDevices();
        return list
          .filter((d) => d.kind === 'audioinput' && d.deviceId)
          .map((d, idx) => ({
            id: d.deviceId,
            label: d.label || `Microphone ${idx + 1}`,
            kind: 'mic' as const,
          }));
      } catch {
        return [];
      }
    },

    async captureImage(request: CaptureImageRequest): Promise<CaptureArtifact> {
      const createdAt = Date.now();
      const mainCanvas = findMainDesktopCanvas();
      let snap: { bytes: Uint8Array; dataUrl: string; width: number; height: number } | null = null;

      if (mainCanvas && mainCanvas.width > 0 && mainCanvas.height > 0) {
        // Wait one animation frame so hidden HUD overlays are flushed out of the framebuffer.
        await new Promise<void>((resolve) =>
          typeof requestAnimationFrame === 'function'
            ? requestAnimationFrame(() => resolve())
            : setTimeout(resolve, 16),
        );
        try {
          snap = await cropCanvasToPng(
            mainCanvas,
            mainCanvas.width,
            mainCanvas.height,
            request.rect,
          );
        } catch {
          snap = null;
        }
      }

      if (!snap && typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
        try {
          const stream = await navigator.mediaDevices.getDisplayMedia({
            video: true,
            audio: false,
          });
          const video = document.createElement('video');
          video.srcObject = stream;
          video.muted = true;
          await video.play();
          await new Promise((r) => setTimeout(r, 80));
          snap = await cropCanvasToPng(
            video,
            video.videoWidth || window.innerWidth,
            video.videoHeight || window.innerHeight,
            request.rect,
          );
          for (const track of stream.getTracks()) track.stop();
        } catch {
          snap = null;
        }
      }

      const finalSnap = snap ?? (await renderFallbackSnapshot(request.rect));
      return {
        id: nextArtifactId(),
        kind: 'image',
        filename: captureFilename('image', 'png', new Date(createdAt)),
        mimeType: 'image/png',
        dataUrl: finalSnap.dataUrl,
        bytes: finalSnap.bytes,
        width: finalSnap.width,
        height: finalSnap.height,
        createdAt,
      };
    },

    async startRecording(request: CaptureRecordingRequest): Promise<CaptureSessionHandle> {
      const startedAt = Date.now();
      const tracksToStop: MediaStreamTrack[] = [];
      let cropRaf = 0;
      let audioCtx: AudioContext | null = null;
      let videoStream: MediaStream | null = null;
      let recWidth = Math.round(
        request.rect?.width ?? (typeof window !== 'undefined' ? window.innerWidth : 1280),
      );
      let recHeight = Math.round(
        request.rect?.height ?? (typeof window !== 'undefined' ? window.innerHeight : 800),
      );

      const mainCanvas = findMainDesktopCanvas();
      if (mainCanvas && typeof mainCanvas.captureStream === 'function') {
        if (request.rect) {
          const winW = Math.max(1, window.innerWidth);
          const winH = Math.max(1, window.innerHeight);
          const scaleX = mainCanvas.width / winW;
          const scaleY = mainCanvas.height / winH;
          const sx = Math.max(0, Math.round(request.rect.x * scaleX));
          const sy = Math.max(0, Math.round(request.rect.y * scaleY));
          const sw = Math.max(
            2,
            Math.min(mainCanvas.width - sx, Math.round(request.rect.width * scaleX)),
          );
          const sh = Math.max(
            2,
            Math.min(mainCanvas.height - sy, Math.round(request.rect.height * scaleY)),
          );
          recWidth = sw;
          recHeight = sh;
          const cropCanvas = document.createElement('canvas');
          cropCanvas.width = sw;
          cropCanvas.height = sh;
          const ctx = cropCanvas.getContext('2d');
          const pump = (): void => {
            if (ctx) ctx.drawImage(mainCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
            cropRaf = requestAnimationFrame(pump);
          };
          pump();
          videoStream = cropCanvas.captureStream(30);
        } else {
          recWidth = mainCanvas.width;
          recHeight = mainCanvas.height;
          videoStream = mainCanvas.captureStream(30);
        }
      } else if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getDisplayMedia) {
        videoStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: 30 },
          audio: request.captureSystemAudio,
        });
      }

      if (!videoStream) {
        // Synthetic fallback canvas stream so recording flow remains testable even without display APIs.
        const fallback = document.createElement('canvas');
        fallback.width = Math.max(320, recWidth);
        fallback.height = Math.max(200, recHeight);
        const ctx = fallback.getContext('2d');
        const draw = (): void => {
          if (ctx) {
            ctx.fillStyle = '#141e2e';
            ctx.fillRect(0, 0, fallback.width, fallback.height);
            ctx.fillStyle = '#ffffff';
            ctx.font = '600 18px system-ui, sans-serif';
            ctx.fillText(`Recording ${((Date.now() - startedAt) / 1000).toFixed(1)}s`, 24, 42);
          }
          cropRaf = requestAnimationFrame(draw);
        };
        draw();
        videoStream =
          typeof fallback.captureStream === 'function'
            ? fallback.captureStream(15)
            : new MediaStream();
      }

      for (const track of videoStream.getTracks()) tracksToStop.push(track);

      // Optional microphone audio track
      const audioStreams: MediaStream[] = [];
      if (videoStream.getAudioTracks().length > 0) {
        audioStreams.push(new MediaStream(videoStream.getAudioTracks()));
      }
      if (
        request.microphoneId &&
        typeof navigator !== 'undefined' &&
        navigator.mediaDevices?.getUserMedia
      ) {
        try {
          const micStream = await navigator.mediaDevices.getUserMedia({
            audio: { deviceId: { exact: request.microphoneId } },
          });
          for (const t of micStream.getTracks()) tracksToStop.push(t);
          audioStreams.push(micStream);
        } catch {
          // Proceed with video-only if microphone permission is denied.
        }
      }

      const finalTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStreams.length === 1) {
        finalTracks.push(...audioStreams[0]!.getAudioTracks());
      } else if (audioStreams.length > 1 && typeof AudioContext !== 'undefined') {
        audioCtx = new AudioContext();
        const dest = audioCtx.createMediaStreamDestination();
        for (const stream of audioStreams) {
          audioCtx.createMediaStreamSource(stream).connect(dest);
        }
        finalTracks.push(...dest.stream.getAudioTracks());
      }

      const combined = new MediaStream(finalTracks);
      const mimeType = pickRecorderMimeType();
      const chunks: Blob[] = [];
      const recorder =
        typeof MediaRecorder !== 'undefined' && finalTracks.length > 0
          ? new MediaRecorder(combined, { mimeType })
          : null;

      if (recorder) {
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.start(250);
      }

      const cleanup = (): void => {
        if (cropRaf) cancelAnimationFrame(cropRaf);
        cropRaf = 0;
        for (const track of tracksToStop) track.stop();
        if (audioCtx) {
          void audioCtx.close().catch(() => undefined);
          audioCtx = null;
        }
      };

      return {
        stop: async () => {
          const durationMs = Math.max(100, Date.now() - startedAt);
          if (!recorder || recorder.state === 'inactive') {
            cleanup();
            return null;
          }
          const blob = await new Promise<Blob>((resolve) => {
            recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
            recorder.stop();
          });
          cleanup();
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const dataUrl =
            typeof URL !== 'undefined' && URL.createObjectURL ? URL.createObjectURL(blob) : '';
          const ext = mimeType.includes('mp4') ? 'mp4' : 'webm';
          return {
            id: nextArtifactId(),
            kind: 'video',
            filename: captureFilename('video', ext),
            mimeType,
            dataUrl,
            bytes,
            width: recWidth,
            height: recHeight,
            durationMs,
            createdAt: Date.now(),
          };
        },
        cancel: () => {
          if (recorder && recorder.state !== 'inactive') {
            try {
              recorder.stop();
            } catch {
              // Ignore stop errors during cancel.
            }
          }
          cleanup();
        },
      };
    },

    async saveArtifact(artifact, destination, customFolder) {
      if (destination === 'clipboard') {
        await this.copyArtifact(artifact);
        return undefined;
      }
      const dir =
        destination === 'documents'
          ? documentsDir
          : destination === 'other' && customFolder
            ? customFolder
            : desktopDir;
      const fullPath = `${dir.replace(/\/+$/, '')}/${artifact.filename}`;
      if (options.writeFile) {
        await options.writeFile(fullPath, artifact.bytes);
      }
      return fullPath;
    },

    async copyArtifact(artifact) {
      if (typeof navigator === 'undefined' || !navigator.clipboard) return false;
      try {
        if (
          artifact.kind === 'image' &&
          typeof ClipboardItem !== 'undefined' &&
          artifact.bytes.byteLength > 0
        ) {
          const copy = new Uint8Array(artifact.bytes.byteLength);
          copy.set(artifact.bytes);
          const blob = new Blob([copy], { type: 'image/png' });
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          return true;
        }
        if (artifact.dataUrl) {
          await navigator.clipboard.writeText(artifact.dataUrl);
          return true;
        }
      } catch {
        return false;
      }
      return false;
    },

    ...(options.deleteFile ? { deleteArtifact: options.deleteFile } : {}),
    ...(options.revealInFiles ? { revealInFiles: options.revealInFiles } : {}),
    ...(options.pickFolder ? { pickOtherLocation: options.pickFolder } : {}),
  };
}
