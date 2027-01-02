/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { openOptics, type CameraFeed, type Cameras } from '../../core/optics/open.js';
import type { OpticPort, OpticSource } from '../../core/optics/port.js';
import type { ScreenPort } from '../../core/screen/port.js';
import { phrase, type Said } from '../../locale/phrase.js';
import type { MediaPrivacyPort } from '../../privacy/ports.js';

declare global {
  interface MediaTrackCapabilities {
    readonly torch?: boolean;
  }
  interface MediaTrackConstraintSet {
    readonly torch?: boolean;
  }
}

/** A camera without a name yet: browsers tell names once one was allowed. */
const ANY = 'camera';
const IDEAL = { width: { ideal: 1920 }, height: { ideal: 1080 } } as const;
/** Cameras that look down on a desk already are named so by their makers. */
const LOOKS_DOWN = /desk ?view/i;

async function camerasNow(): Promise<readonly OpticSource[]> {
  const { mediaDevices } = navigator;
  const devices = mediaDevices ? await mediaDevices.enumerateDevices() : [];
  return devices
    .filter(({ kind }) => kind === 'videoinput')
    .map(({ deviceId, label }): OpticSource => {
      const id = deviceId || ANY;
      if (LOOKS_DOWN.test(label)) return { id, kind: 'desk' };
      return { id, kind: 'camera', ...(label ? { name: label } : {}) };
    });
}

const told = (error: unknown): Said => {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return phrase('The camera is not allowed here.');
    if (error.name === 'NotFoundError') return phrase('No camera is connected.');
    if (error.name === 'NotReadableError') return phrase('Another program uses the camera.');
  }
  return error instanceof Error ? error.message : String(error);
};

async function feedOf(stream: MediaStream, end: () => void): Promise<CameraFeed> {
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = stream;
  await video.play();
  const board = document.createElement('canvas');
  const ctx = board.getContext('2d', { willReadFrequently: true });
  const [track] = stream.getVideoTracks();
  const lamp = track?.getCapabilities?.().torch === true;
  return {
    width: video.videoWidth,
    height: video.videoHeight,
    look: (area, width, height) => {
      if (!ctx || video.readyState < 2) return null;
      if (board.width !== width) board.width = width;
      if (board.height !== height) board.height = height;
      ctx.drawImage(video, area.x, area.y, area.width, area.height, 0, 0, width, height);
      return { width, height, pixels: ctx.getImageData(0, 0, width, height).data };
    },
    stop: () => {
      video.srcObject = null;
      end();
    },
    ...(lamp ? { light: (on) => track.applyConstraints({ advanced: [{ torch: on }] }) } : {}),
  };
}

/** The cameras of the browser, and the page as a screen. */
export function pageOptics(
  screen: ScreenPort,
  privacy: () => MediaPrivacyPort | undefined,
): OpticPort {
  const cameras: Cameras = {
    list: camerasNow,
    watch: (changed) => {
      if (typeof navigator !== 'undefined') {
        navigator.mediaDevices?.addEventListener('devicechange', changed);
      }
    },
    start: async (id, gone) => {
      const port = privacy();
      // The shell asks first, and shows that the camera is on.
      const session = await port?.startStream?.({
        kind: 'camera',
        client: 'magnifier',
        appName: 'Magnifier',
      });
      if (session === null) return null;
      const which = id === ANY ? {} : { deviceId: { exact: id } };
      let stream: MediaStream | undefined;
      // The person can take the camera away from the bar of the screen.
      const unwatch = port?.subscribe(() => {
        if (typeof session !== 'string') return;
        if (!port.state().active.some((one) => one.id === session)) gone();
      });
      const end = (): void => {
        unwatch?.();
        for (const track of stream?.getTracks() ?? []) track.stop();
        if (typeof session === 'string') port?.stopSession(session);
      };
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { ...IDEAL, ...which },
          audio: false,
        });
        for (const track of stream.getTracks()) track.addEventListener('ended', gone);
        return await feedOf(stream, end);
      } catch (error) {
        end();
        throw error;
      }
    },
  };
  return openOptics(screen, cameras, told);
}
