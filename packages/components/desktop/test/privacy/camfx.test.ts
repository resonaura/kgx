/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { describe, expect, it } from 'vitest';
import {
  classifyHandGestures,
  edgeLightPointerAttenuation,
  edgeLightRgb,
  INITIAL_CENTER_STAGE,
  stepCenterStageSpring,
  targetCenterStageFrame,
  type DetectedHand,
} from '../../src/privacy/camfx-math.js';
import { createBrowserCameraFxPort } from '../../src/privacy/browser/camfx.js';
import { createBrowserMediaPrivacyMonitor } from '../../src/privacy/browser/monitor.js';
import { createBrowserPrivacyStack } from '../../src/privacy/browser/stack.js';

function makeHand(spec: {
  thumbUp?: boolean;
  thumbDown?: boolean;
  index?: boolean;
  middle?: boolean;
  ring?: boolean;
  pinky?: boolean;
  offsetX?: number;
}): DetectedHand {
  const ox = spec.offsetX ?? 0.5;
  const lm = Array.from({ length: 21 }, () => ({ x: ox, y: 0.55 }));
  lm[0] = { x: ox, y: 0.65 }; // wrist
  lm[5] = { x: ox - 0.04, y: 0.54 };
  lm[6] = { x: ox - 0.04, y: 0.48 };
  lm[8] = spec.index ? { x: ox - 0.04, y: 0.3 } : { x: ox - 0.04, y: 0.56 };
  lm[9] = { x: ox, y: 0.54 };
  lm[10] = { x: ox, y: 0.48 };
  lm[12] = spec.middle ? { x: ox, y: 0.28 } : { x: ox, y: 0.56 };
  lm[13] = { x: ox + 0.04, y: 0.54 };
  lm[14] = { x: ox + 0.04, y: 0.48 };
  lm[16] = spec.ring ? { x: ox + 0.04, y: 0.3 } : { x: ox + 0.04, y: 0.56 };
  lm[17] = { x: ox + 0.08, y: 0.54 };
  lm[18] = { x: ox + 0.08, y: 0.48 };
  lm[20] = spec.pinky ? { x: ox + 0.08, y: 0.32 } : { x: ox + 0.08, y: 0.56 };
  lm[3] = { x: ox - 0.08, y: 0.56 };
  lm[4] = spec.thumbUp
    ? { x: ox - 0.14, y: 0.42 }
    : spec.thumbDown
      ? { x: ox - 0.14, y: 0.8 }
      : { x: ox - 0.05, y: 0.56 };
  return { landmarks: lm };
}

describe('CameraFX math: Center Stage spring, Hand Gestures, Edge Light pointer recession', () => {
  it('widens Center Stage zoom when a second face enters frame and converges without overshoot', () => {
    const oneFace = targetCenterStageFrame([{ x: 0.35, y: 0.3, width: 0.2, height: 0.25 }]);
    const twoFaces = targetCenterStageFrame([
      { x: 0.12, y: 0.3, width: 0.2, height: 0.25 },
      { x: 0.68, y: 0.3, width: 0.2, height: 0.25 },
    ]);
    expect(oneFace.zoom).toBeGreaterThan(twoFaces.zoom);

    let spring = INITIAL_CENTER_STAGE;
    for (let i = 0; i < 40; i += 1) {
      spring = stepCenterStageSpring(spring, oneFace, 0.033);
    }
    expect(Math.abs(spring.cx - oneFace.cx)).toBeLessThan(0.02);
    expect(Math.abs(spring.zoom - oneFace.zoom)).toBeLessThan(0.03);
  });

  it('classifies single-hand and two-hand Reactions accurately', () => {
    expect(classifyHandGestures([makeHand({ thumbUp: true })])).toBe('thumbs-up');
    expect(classifyHandGestures([makeHand({ thumbDown: true })])).toBe('thumbs-down');
    expect(classifyHandGestures([makeHand({ index: true, middle: true })])).toBe('balloons');
    expect(classifyHandGestures([makeHand({ index: true, pinky: true })])).toBe('lasers');
    expect(
      classifyHandGestures([
        makeHand({ thumbUp: true, offsetX: 0.3 }),
        makeHand({ thumbUp: true, offsetX: 0.7 }),
      ]),
    ).toBe('fireworks');
    expect(
      classifyHandGestures([
        makeHand({ thumbDown: true, offsetX: 0.3 }),
        makeHand({ thumbDown: true, offsetX: 0.7 }),
      ]),
    ).toBe('rain');
    expect(
      classifyHandGestures([
        makeHand({ index: true, middle: true, offsetX: 0.3 }),
        makeHand({ index: true, middle: true, offsetX: 0.7 }),
      ]),
    ).toBe('confetti');
  });

  it('computes warm-to-cool Edge Light RGB and smoothly fades near pointer', () => {
    const [wr, , wb] = edgeLightRgb(0);
    const [cr, , cb] = edgeLightRgb(1);
    expect(wr).toBeGreaterThan(wb);
    expect(cb).toBeGreaterThan(cr);

    const near = edgeLightPointerAttenuation(10, 10, 12, 12, 170);
    const far = edgeLightPointerAttenuation(10, 10, 400, 400, 170);
    expect(near).toBeLessThan(0.1);
    expect(far).toBe(1);
  });
});

describe('Browser CameraFX & integrated Privacy Stack', () => {
  it('enforces per-app effect persistence, zero-copy bypass, Presenter Overlay, and TCC revocation cutoff', async () => {
    const stack = createBrowserPrivacyStack({ persist: false });
    try {
      // Zero idle overhead when no app uses camera.
      expect(stack.cameraFx.state().processing).toBe(false);

      // Independent per-app effect storage: Portrait in Discord does NOT affect OBS.
      stack.cameraFx.updateEffects('com.discordapp.Discord', {
        portrait: true,
        portraitBlur: 0.8,
        reactionsGestures: false,
      });
      stack.cameraFx.updateEffects('com.obsproject.Studio', {
        portrait: false,
        reactionsGestures: false,
      });
      expect(stack.cameraFx.effectsFor('com.discordapp.Discord').portrait).toBe(true);
      expect(stack.cameraFx.effectsFor('com.obsproject.Studio').portrait).toBe(false);

      // Start OBS camera with all effects OFF -> zero-copy bypass (`processing: false`).
      const obsCam = await stack.mediaPrivacy.startStream!({
        kind: 'camera',
        client: 'com.obsproject.Studio',
        appName: 'OBS Studio',
        real: false,
      });
      expect(obsCam).not.toBeNull();
      expect(stack.cameraFx.state().processing).toBe(false);

      // Enabling Portrait engages processing immediately.
      stack.cameraFx.updateEffects('com.obsproject.Studio', { portrait: true });
      expect(stack.cameraFx.state().processing).toBe(true);

      // Revoking Camera TCC permission immediately terminates the active OBS camera stream and returns to idle!
      stack.privacy.setPermission({
        service: 'camera',
        client: 'com.obsproject.Studio',
        authValue: 'denied',
      });
      expect(stack.mediaPrivacy.state().active).toHaveLength(0);
      expect(stack.cameraFx.state().processing).toBe(false);

      // Presenter Overlay Small/Large state toggles
      stack.cameraFx.setPresenter({ mode: 'large', swapSide: true, fillBackground: true });
      expect(stack.cameraFx.state().presenter).toMatchObject({
        mode: 'large',
        swapSide: true,
        fillBackground: true,
      });
    } finally {
      stack.dispose();
    }
  });

  it('suspends ONNX sessions when camera becomes idle or all effects are turned off', async () => {
    let suspended = 0;
    const media = createBrowserMediaPrivacyMonitor();
    const cam = createBrowserCameraFxPort({
      mediaPrivacy: media.port,
      onnx: {
        segmentPerson: async () => null,
        detectFaces: async () => [],
        detectHands: async () => [],
        suspend: async () => {
          suspended += 1;
        },
        isReady: () => true,
      },
    });
    try {
      const sid = await media.port.startStream!({
        kind: 'camera',
        client: 'com.resonaura.meet',
        appName: 'Yuzu Meet',
        real: false,
      });
      cam.port.updateEffects('com.resonaura.meet', { portrait: true, reactionsGestures: false });
      expect(cam.port.state().processing).toBe(true);

      cam.port.updateEffects('com.resonaura.meet', { portrait: false, reactionsGestures: false });
      expect(cam.port.state().processing).toBe(false);
      expect(suspended).toBeGreaterThanOrEqual(1);
      if (sid) media.port.stopSession(sid);
    } finally {
      cam.dispose();
      media.dispose();
    }
  });
});
