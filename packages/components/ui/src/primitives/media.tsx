/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import type {
  HostCanvasProps,
  HostCheckboxProps,
  HostFileInputProps,
  HostImageProps,
  HostLinkProps,
  HostProgressiveBlurProps,
  HostRangeInputProps,
  HostScrollViewProps,
  HostCaretProps,
  HostMirrorProps,
  HostTextAreaProps,
  HostTextInputProps,
  HostVariableBlurProps,
  HostVectorProps,
  HostVideoProps,
} from '@kgx/host';
import { mergeCaretStyle, type CaretStyleSpec } from '@kgx/ir';
import { sliderDetent } from '../controls/haptics.js';
import { MediaComposition } from './composition.js';
import { useKgxUi } from './context.js';
import { ForegroundContext } from './text/foreground.js';
import { resolveColorToCss, responsiveWidth } from '@kgx/host';
import { composeStyles } from '../styles/sheet.js';
import { CustomScrollFrame, type CustomScrollFrameProps } from './scroll/scroll-container.js';
import { resolveScrollableAxes } from './scroll/style-split.js';

/** Blurs the content underneath, increasing the radius toward `edge` (`bottom` by default, or `top`). */
export function ProgressiveBlur({
  maxRadius,
  start = 0,
  edge = 'bottom',
  style,
}: Omit<HostProgressiveBlurProps, 'start'> & {
  readonly start?: number;
}): React.ReactElement | null {
  const ctx = useKgxUi();
  if (ctx.viewport.reducedTransparency || !Number.isFinite(maxRadius) || maxRadius <= 0)
    return null;
  const props = {
    maxRadius: Math.min(32, maxRadius),
    start: Number.isFinite(start) ? Math.max(0, Math.min(0.99, start)) : 0,
    edge,
    style,
  };
  return ctx.contentHost.renderProgressiveBlur?.(props, ctx) ?? null;
}

/**
 * macOS-style feathered variable backdrop blur (`CAFilter` `variableBlur` / backdrop halo).
 * Progressively ramps blur from 0 outside the container across a smooth SDF rounded-rect bleed
 * to full blur underneath and between floating glass surfaces. Respects `reducedTransparency`.
 */
export function VariableBlur({
  maxRadius,
  spread,
  cornerRadius = 28,
  bleed,
  scrimOpacity = 0,
  saturation = 1.08,
  style,
}: HostVariableBlurProps): React.ReactElement | null {
  const ctx = useKgxUi();
  if (ctx.viewport.reducedTransparency || !Number.isFinite(maxRadius) || maxRadius <= 0)
    return null;
  const clampedSpread = Number.isFinite(spread) ? Math.max(4, Math.min(160, spread)) : 44;
  const props: HostVariableBlurProps = {
    maxRadius: Math.min(48, maxRadius),
    spread: clampedSpread,
    cornerRadius: Number.isFinite(cornerRadius) ? Math.max(0, cornerRadius) : 28,
    bleed: {
      left: Math.max(0, bleed?.left ?? clampedSpread),
      top: Math.max(0, bleed?.top ?? clampedSpread),
      right: Math.max(0, bleed?.right ?? clampedSpread),
      bottom: Math.max(0, bleed?.bottom ?? clampedSpread),
    },
    scrimOpacity: Number.isFinite(scrimOpacity) ? Math.max(0, Math.min(0.6, scrimOpacity)) : 0,
    saturation: Number.isFinite(saturation) ? Math.max(0.5, Math.min(2, saturation)) : 1.08,
    style,
  };
  return (
    ctx.contentHost.renderVariableBlur?.(props, ctx) ??
    ctx.host.renderVariableBlur?.(props, ctx) ??
    null
  );
}

/** Platform-neutral range input leaf delegated strictly to `UiHostAdapter`. */
export function RangeInput(props: HostRangeInputProps): React.ReactElement {
  const ctx = useKgxUi();
  const position = React.useRef(sliderDetent(props.value, props.min, props.max, props.step));
  React.useEffect(() => {
    position.current = sliderDetent(props.value, props.min, props.max, props.step);
  }, [props.value, props.min, props.max, props.step]);
  const input = {
    ...props,
    onChange: (value: number) => {
      const next = sliderDetent(value, props.min, props.max, props.step);
      if (
        !props.disabled &&
        next !== undefined &&
        position.current !== undefined &&
        next !== position.current
      )
        ctx.haptics?.perform('detent');
      position.current = next;
      props.onChange?.(value);
    },
  };
  return ctx.contentHost.renderRangeInput?.(input, ctx) ?? ctx.host.renderRangeInput(input, ctx);
}

/** Platform-neutral text input leaf delegated strictly to `UiHostAdapter`. */
export function TextInput({
  caret,
  ...props
}: HostTextInputProps & { readonly caret?: CaretStyleSpec }): React.ReactElement {
  const parent = useKgxUi();
  const ctx = caret ? { ...parent, caret: mergeCaretStyle(parent.caret, caret) } : parent;
  if (ctx.contentHost.renderTextInput) return ctx.contentHost.renderTextInput(props, ctx);
  return ctx.host.renderTextInput(props, ctx);
}

/** Platform-neutral multi-line text area leaf delegated strictly to `UiHostAdapter`. */
export function TextArea(props: HostTextAreaProps): React.ReactElement {
  const ctx = useKgxUi();
  return ctx.contentHost.renderTextArea?.(props, ctx) ?? ctx.host.renderTextArea(props, ctx);
}

/** The caret of the app, for an editor that draws its own text. The host paints it. */
export function TextCaret({
  caret,
  ...props
}: HostCaretProps & { readonly caret?: CaretStyleSpec }): React.ReactElement {
  const parent = useKgxUi();
  const ctx = caret ? { ...parent, caret: mergeCaretStyle(parent.caret, caret) } : parent;
  return ctx.contentHost.renderCaret?.(props, ctx) ?? ctx.host.renderCaret(props, ctx);
}

/** Another box once more, live, by its `mirrorName`. A host that cannot shows an empty box. */
export function Mirror({ source, style }: HostMirrorProps): React.ReactElement {
  const ctx = useKgxUi();
  return (
    ctx.contentHost.renderMirror?.({ source, style }, ctx) ??
    ctx.contentHost.renderBox({ style }, ctx)
  );
}

export { SelectInput } from './kit/picker/legacy.js';

/** Platform-neutral checkbox leaf delegated strictly to `UiHostAdapter`. */
export function CheckboxInput(props: HostCheckboxProps): React.ReactElement {
  const ctx = useKgxUi();
  if (ctx.contentHost.renderCheckbox) return ctx.contentHost.renderCheckbox(props, ctx);
  if (ctx.contentHost !== ctx.host) {
    return ctx.contentHost.renderPressable(
      {
        id: props.id,
        role: 'checkbox',
        ariaLabel: props.ariaLabel,
        ariaChecked: props.checked,
        disabled: props.disabled,
        onPress: props.disabled ? undefined : () => props.onChange?.(!props.checked),
        style: props.style,
        children: props.checked ? ctx.contentHost.renderText({ children: '✓' }, ctx) : null,
      },
      ctx,
    );
  }
  return ctx.host.renderCheckbox(props, ctx);
}

/** Platform-neutral file input leaf delegated strictly to `UiHostAdapter`. */
export function FileInput(props: HostFileInputProps): React.ReactElement {
  const ctx = useKgxUi();
  if (ctx.contentHost.renderFileInput) return ctx.contentHost.renderFileInput(props, ctx);
  if (ctx.contentHost !== ctx.host) {
    return ctx.contentHost.renderPressable(
      {
        id: props.id,
        ariaLabel: props.ariaLabel ?? 'Choose file',
        disabled: props.disabled,
        style: props.style,
        children: ctx.contentHost.renderText({ children: props.ariaLabel ?? 'Choose file' }, ctx),
      },
      ctx,
    );
  }
  return ctx.host.renderFileInput(props, ctx);
}

/** Platform-neutral scrollable viewport wrapped with theme-adapted custom overlay scrollbars. */
export function ScrollView({
  renderOverlay,
  ...props
}: HostScrollViewProps & Pick<CustomScrollFrameProps, 'renderOverlay'>): React.ReactElement {
  const ctx = useKgxUi();
  const orientation = props.orientation ?? 'vertical';
  const styleAxes = resolveScrollableAxes(props.style, responsiveWidth(ctx));
  const bothPolicy = props.scrollPolicy === 'both' || props.scrollPolicy === 'free';
  const axes = {
    vertical: bothPolicy || orientation === 'vertical' || styleAxes.vertical,
    horizontal: bothPolicy || orientation === 'horizontal' || styleAxes.horizontal,
  };
  return (
    <CustomScrollFrame
      style={props.style}
      axes={axes}
      visibility={props.scrollbarVisibility}
      scrollbar={props.scrollbar}
      hideScrollBar={props.hideScrollBar}
      hidden={props.hidden}
      renderOverlay={renderOverlay}
      externalRef={props.scrollRef}
      onScroll={props.onScroll}
      scrollId={props.scrollId ?? props.id}
      renderViewport={(viewportRef, viewportStyle, notifyScroll, scrollId) => {
        const innerProps: HostScrollViewProps = {
          ...props,
          hideScrollBar: true,
          scrollRef: viewportRef,
          style: viewportStyle,
          onScroll: notifyScroll,
          scrollId,
        };
        return (
          ctx.contentHost.renderScrollView?.(innerProps, ctx) ??
          ctx.host.renderScrollView(innerProps, ctx)
        );
      }}
    />
  );
}

/** Platform-neutral image leaf delegated strictly to `UiHostAdapter`. */
export function Image(props: HostImageProps): React.ReactElement {
  const ctx = useKgxUi();
  return ctx.contentHost.renderImage?.(props, ctx) ?? ctx.host.renderImage(props, ctx);
}

/** Platform-neutral vector graphic leaf (QR matrices, charts, icons) delegated to `UiHostAdapter`. */
export function VectorGraphic(props: HostVectorProps): React.ReactElement {
  const ctx = useKgxUi();
  const foreground = React.useContext(ForegroundContext);
  return ctx.contentHost.renderVector(
    foreground
      ? {
          ...props,
          stroke:
            props.stroke === 'currentColor'
              ? resolveColorToCss(foreground, ctx.theme, false)
              : props.stroke,
          fill:
            props.fill === 'currentColor'
              ? resolveColorToCss(foreground, ctx.theme, false)
              : props.fill,
          style: composeStyles({ typography: { color: foreground } }, props.style),
        }
      : props,
    ctx,
  );
}

/** Platform-neutral video surface delegated strictly to `UiHostAdapter` (DOM video / native decoder texture). */
export function VideoSurface(props: HostVideoProps): React.ReactElement {
  const ctx = useKgxUi();
  // Hosts never import the component layer; composed video gets the shared composer from here.
  const hostProps: HostVideoProps =
    (props.composition || props.ambilight) && !props.composer
      ? { ...props, composer: MediaComposition }
      : props;
  if (ctx.contentHost.renderVideo) return ctx.contentHost.renderVideo(hostProps, ctx);
  return ctx.host.renderVideo(hostProps, ctx);
}

/** Platform-neutral raster canvas surface delegated strictly to `UiHostAdapter` (DOM canvas / native GPU surface). */
export function CanvasSurface(props: HostCanvasProps): React.ReactElement {
  const ctx = useKgxUi();
  return ctx.contentHost.renderCanvas?.(props, ctx) ?? ctx.host.renderCanvas(props, ctx);
}

/** Platform-neutral link leaf delegated strictly to `UiHostAdapter`. */
export function KgxLink(props: HostLinkProps): React.ReactElement {
  const ctx = useKgxUi();
  return ctx.contentHost.renderLink?.(props, ctx) ?? ctx.host.renderLink(props, ctx);
}
