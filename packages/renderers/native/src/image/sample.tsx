/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useEffect, useRef, useState } from 'react';
import type { EventPayload, StyleDesc } from '@kgx/react';
import type { HostImageProps } from '@kgx/host';
import { sampleImage } from './backend.js';

export function KgxImage({
  image,
  style,
}: {
  readonly image: HostImageProps;
  readonly style: StyleDesc;
}) {
  const [loaded, setLoaded] = useState<string>();
  const callback = useRef(image.onVisualSample);
  callback.current = image.onVisualSample;
  const sampling = Boolean(image.onVisualSample);
  useEffect(() => {
    if (!sampling || loaded !== image.src) return;
    let active = true;
    void sampleImage(image.src)
      .then((sample) => {
        if (active) callback.current?.(sample);
      })
      .catch(() => {
        // Decoding may fail while a camera is offline (or Skia is not installed); preserve
        // unknown/neutral contrast.
        if (active) callback.current?.(null);
      });
    return () => {
      active = false;
    };
  }, [image.src, sampling, loaded]);
  return (
    <img
      testId={image.id}
      src={image.src}
      alt={image.alt}
      role={image.ariaHidden ? 'presentation' : 'img'}
      aria-label={image.ariaHidden ? undefined : image.alt}
      style={style}
      objectFit={image.objectFit ?? 'fill'}
      transitionMs={image.transitionMs}
      onLoad={(event: EventPayload) => {
        if (sampling) setLoaded(image.src);
        if (typeof event.width === 'number' && typeof event.height === 'number')
          image.onLoad?.({ width: event.width, height: event.height });
      }}
    />
  );
}
