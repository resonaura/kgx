/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import * as React from 'react';
import type { HostImageProps } from '@kgx/host';
import type { RenderContext } from '@kgx/host';
import { compileStyleToReactCss } from './react-dom.js';
import { createDomPixelSampler } from './media/sample.js';

export function DomImage({
  props,
  context,
}: {
  readonly props: HostImageProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const image = React.useRef<HTMLImageElement>(null);
  const fadeMs =
    !context.viewport.reducedMotion && props.transitionMs && props.transitionMs > 0
      ? props.transitionMs
      : 0;
  const [loadedSrc, setLoadedSrc] = React.useState<string | undefined>(undefined);
  const revealed = fadeMs === 0 || (props.src !== undefined && loadedSrc === props.src);

  React.useEffect(() => {
    const node = image.current;
    if (fadeMs > 0 && node?.complete && node.naturalWidth > 0 && props.src) {
      setLoadedSrc(props.src);
    }
    const callback = props.onVisualSample;
    if (!node || !callback) return;
    const sample = createDomPixelSampler();
    const report = () => callback(sample(node));
    if (node.complete && node.naturalWidth > 0) report();
    node.addEventListener('load', report);
    return () => node.removeEventListener('load', report);
  }, [props.src, props.onVisualSample, fadeMs]);
  const { style } = compileStyleToReactCss(props.style ?? {}, context);
  const filter = props.dropShadow
    ? `drop-shadow(${props.dropShadow.offsetX}px ${props.dropShadow.offsetY}px ${props.dropShadow.blurRadius}px ${props.dropShadow.color})`
    : style.filter;
  const mergedStyle: React.CSSProperties = {
    ...style,
    ...(props.objectFit ? { objectFit: props.objectFit } : {}),
    ...(filter !== undefined ? { filter } : {}),
    ...(fadeMs > 0
      ? {
          opacity: revealed ? (style.opacity ?? 1) : 0,
          transition: `opacity ${fadeMs}ms cubic-bezier(0.22, 1, 0.36, 1)`,
        }
      : {}),
  };
  return (
    <img
      ref={image}
      id={props.id}
      className={props.className}
      src={props.src}
      alt={props.alt ?? ''}
      aria-hidden={props.ariaHidden}
      onLoad={(event) => {
        if (fadeMs > 0 && props.src) setLoadedSrc(props.src);
        props.onLoad?.({
          width: event.currentTarget.naturalWidth,
          height: event.currentTarget.naturalHeight,
        });
      }}
      data-kgx-kind="image"
      style={mergedStyle}
    />
  );
}
