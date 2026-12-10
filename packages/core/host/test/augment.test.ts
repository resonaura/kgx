import type * as React from 'react';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { RenderContext, UiContentHost, UiHostAdapter } from '../src/index.js';
import { mediaFrameLayout, playbackVolume } from '../src/index.js';

interface DemoTimelineProps {
  readonly events: readonly string[];
}

declare module '../src/index.js' {
  interface UiHostExtensions {
    renderDemoTimeline?(props: DemoTimelineProps, context: RenderContext): React.ReactElement;
  }
}

describe('host extensions', () => {
  it('applications add typed optional leaves through declaration merging', () => {
    expectTypeOf<UiHostAdapter['renderDemoTimeline']>().toEqualTypeOf<
      ((props: DemoTimelineProps, context: RenderContext) => React.ReactElement) | undefined
    >();
    expectTypeOf<UiContentHost['renderDemoTimeline']>().toEqualTypeOf<
      ((props: DemoTimelineProps, context: RenderContext) => React.ReactElement) | undefined
    >();
  });

  it('the framework contract itself carries no application leaves', () => {
    expectTypeOf<UiHostAdapter>().not.toHaveProperty('renderCameraFilmstrip');
  });
});

describe('media layout', () => {
  it('fits a frame, letterboxes, and reports the cover scale', () => {
    const layout = mediaFrameLayout({ width: 400, height: 400 }, { width: 1600, height: 900 });
    expect(layout).toMatchObject({ width: 400, height: 225, x: 0, y: 87.5, horizontalBars: false });
    expect(layout?.coverScale).toBeCloseTo(400 / 225);
    expect(mediaFrameLayout({ width: 0, height: 10 }, { width: 1, height: 1 })).toBeUndefined();
  });

  it('clamps playback volume', () => {
    expect([
      playbackVolume(undefined),
      playbackVolume(Number.NaN),
      playbackVolume(2),
      playbackVolume(-1),
    ]).toEqual([1, 1, 1, 0]);
  });
});
