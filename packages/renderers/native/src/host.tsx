/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  EventPayload,
  InteractiveEvent,
  MotionEase,
  MotionStyle,
  MotionTargetStyle,
  MotionTargetValue,
  PublicInstance,
} from '@kgx/react';
import { Button } from '@kgx/react/button';
import { colorToken } from '@kgx/ir';
import type { UiMotionEase, UiMotionSpec, UiMotionTarget, UiMotionValue } from '@kgx/ir';
import { resolveColorToCss } from '@kgx/host';
import type { HostBoxProps, RenderContext, UiContentHost } from '@kgx/host';
import type { ReactElement, Ref } from 'react';
import { KgxPressArea } from './bubble.js';
import { assignRef } from '@kgx/host';
import { KgxCanvasMissing } from './canvas.js';
import { renderKgxDialogFrame } from './dialog-frame.js';
import { KgxSelect } from './select.js';
import { KgxGlassRim } from './glass-rim.js';
import { KgxLayoutBox } from './layout-motion.js';
import { KgxImperativeMotionBox, KgxPointerBox } from './motion-layer.js';
import { KgxPopover } from './popover.js';
import { kgxPortal } from './portal.js';
import { KgxPressable, kgxKeyHandler } from './pressable.js';
import { KgxScrollView } from './scroll-view.js';
import { linkScroll } from './scroll-link.js';
import { styleFor } from './style.js';
import { fieldLine, KgxText, textScope } from './text.js';
import { KgxVector } from './shape.js';
import { KgxVideo } from './video.js';
import { KgxImage } from './image/sample.js';
import { KgxMeasuredBounds } from './layout/bounds.js';
import { fieldThemeFor, nativeThemeFor } from './input-theme.js';
import { motion } from '@kgx/react';
import { renderProgressiveBlur } from './progressive-blur.js';
import { KgxRange } from './range.js';

function kgxSecondaryHandler(
  onSecondaryPress?: (point?: { readonly x: number; readonly y: number }) => void,
) {
  if (!onSecondaryPress) return undefined;
  return (event: EventPayload) => {
    if (event.isRightClick || event.button === 2)
      onSecondaryPress(
        typeof event.x === 'number' && typeof event.y === 'number'
          ? { x: event.x, y: event.y }
          : undefined,
      );
  };
}

function kgxMotionEase(ease: UiMotionEase | undefined): MotionEase | undefined {
  if (!ease) return undefined;
  return Array.isArray(ease) ? [ease[0], ease[1], ease[2], ease[3]] : (ease as MotionEase);
}

const kgxMotionValue = (value: UiMotionValue): MotionTargetValue =>
  typeof value === 'number' ? value : [...value];

function kgxMotionInitial(initial: UiMotionSpec['initial']): MotionStyle | false | undefined {
  if (initial === undefined) return false;
  if (initial === false) return false;
  return {
    ...initial,
    ...(initial.blur !== undefined ? { blur: initial.blur } : {}),
  };
}

function kgxMotionTarget(animate: UiMotionTarget): MotionTargetStyle {
  const out: MotionTargetStyle = {};
  if (animate.opacity !== undefined) out.opacity = kgxMotionValue(animate.opacity);
  if (animate.left !== undefined) out.left = kgxMotionValue(animate.left);
  if (animate.x !== undefined) out.x = kgxMotionValue(animate.x);
  if (animate.y !== undefined) out.y = kgxMotionValue(animate.y);
  if (animate.scale !== undefined) out.scale = kgxMotionValue(animate.scale);
  if (animate.scaleX !== undefined) out.scaleX = kgxMotionValue(animate.scaleX);
  if (animate.scaleY !== undefined) out.scaleY = kgxMotionValue(animate.scaleY);
  if (animate.rotate !== undefined) out.rotate = kgxMotionValue(animate.rotate);
  if (animate.blur !== undefined) out.blur = kgxMotionValue(animate.blur);
  return out;
}

function kgxStaticMotionStyle(motion: UiMotionSpec): MotionStyle {
  const end = (value: UiMotionTarget[keyof UiMotionTarget]): number | undefined => {
    if (value === undefined) return undefined;
    if (typeof value === 'number') return value;
    for (let i = value.length - 1; i >= 0; i--) {
      if (typeof value[i] === 'number') return value[i] as number;
    }
    return undefined;
  };
  return {
    opacity: end(motion.animate.opacity),
    left: end(motion.animate.left),
    x: end(motion.animate.x),
    y: end(motion.animate.y),
    scale: end(motion.animate.scale),
    scaleX: end(motion.animate.scaleX),
    scaleY: end(motion.animate.scaleY),
    rotate: end(motion.animate.rotate),
    blur: end(motion.animate.blur),
  };
}

function renderKgxBox(
  boxProps: HostBoxProps,
  context: RenderContext,
  onPress?: () => void,
): ReactElement {
  const {
    children: content,
    style,
    motion: boxMotion,
    layoutTransition,
    id,
    ariaLabel,
    ariaLevel,
    role,
    tabIndex,
    boxRef,
    onBackdropPress,
    stopPropagation,
    onSecondaryPress,
    onKeyDown,
    onPointerEnter,
    onPointerLeave,
    onPointerDown,
    onPointerDownEvent,
    onPointerMoveEvent,
    onPointerUpEvent,
    onPointerCancel,
    onWheelEvent,
    onLayout,
  } = boxProps;
  const resolvedStyle = linkScroll(styleFor(style, context), boxProps);
  const children = textScope(style, content, context);
  if (
    boxProps.dataAttrs?.['kgx-scroll-viewport'] === 'true' &&
    !boxMotion &&
    !layoutTransition &&
    !onPress &&
    !onBackdropPress &&
    !onPointerDownEvent
  ) {
    const canX = resolvedStyle.overflowX === 'scroll';
    const canY = resolvedStyle.overflowY === 'scroll';
    return (
      <KgxScrollView
        props={{
          id,
          scrollId: boxProps.scrollId,
          role,
          ariaLabel,
          style,
          hideScrollBar: true,
          isEnabled: false,
          orientation: canX && !canY ? 'horizontal' : 'vertical',
          scrollPolicy: canX && canY ? 'both' : canX ? 'horizontal' : 'vertical',
          scrollRef: boxRef,
          onScroll:
            boxProps.onScroll && (() => boxProps.onScroll?.({ scrollTop: 0, scrollLeft: 0 })),
          children,
        }}
        context={context}
      />
    );
  }
  const forwardBoxRef = boxRef
    ? (node: PublicInstance | null) => assignRef(boxRef, node)
    : undefined;
  const props = {
    ref: forwardBoxRef,
    testId: id,
    mirrorName: boxProps.mirrorName,
    tabIndex,
    'aria-label': ariaLabel,
    'aria-level': ariaLevel,
    role: role ?? (ariaLabel ? 'group' : undefined),
    onClick:
      onPress || onBackdropPress || stopPropagation
        ? (event: InteractiveEvent) => {
            if (stopPropagation) event.stopPropagation?.();
            onPress?.();
            if (!event.fromChild) onBackdropPress?.();
          }
        : undefined,
    onAuxClick: kgxSecondaryHandler(onSecondaryPress),
    onKeyDown: kgxKeyHandler(onKeyDown),
    onMouseEnter: onPointerEnter,
    onMouseLeave: onPointerLeave,
    onScroll: onWheelEvent
      ? (event: InteractiveEvent) =>
          onWheelEvent({
            deltaX: event.deltaX ?? 0,
            deltaY: -(event.deltaY ?? 0),
            deltaMode: 0, // native engine emits pixel_delta(20px)
            zooms: event.modifiers?.ctrl === true || event.modifiers?.cmd === true,
            clientX: event.x ?? 0,
            clientY: event.y ?? 0,
            preventDefault: () => event.preventDefault?.(),
            stopPropagation: () => event.stopPropagation?.(),
          })
      : undefined,
    preventDefaultEvents: onWheelEvent ? ['scroll'] : undefined,
    stopPropagationEvents: onWheelEvent ? ['scroll'] : undefined,
    onLayout: onLayout
      ? ({ width, height }: EventPayload) => {
          if (typeof width === 'number' && typeof height === 'number') onLayout({ width, height });
        }
      : undefined,
    style: boxMotion
      ? {
          ...resolvedStyle,
          ...(boxMotion.originX !== undefined || boxMotion.originY !== undefined
            ? { transformOrigin: { x: boxMotion.originX ?? 0.5, y: boxMotion.originY ?? 0.5 } }
            : {}),
        }
      : resolvedStyle,
    children,
  };
  const hasPointerEvents = Boolean(
    onPointerDown ||
    onPointerDownEvent ||
    onPointerMoveEvent ||
    onPointerUpEvent ||
    onPointerCancel,
  );
  /** An animated box hears the pointer like any other. */
  const heard = (render: (elementProps: Record<string, unknown>) => ReactElement): ReactElement =>
    hasPointerEvents ? (
      <KgxPointerBox boxProps={boxProps} divProps={props} renderElement={render} />
    ) : (
      render(props)
    );
  if (boxMotion) {
    if (context.viewport.reducedMotion) {
      const staticMotion = kgxStaticMotionStyle(boxMotion);
      return heard((elementProps) => (
        <div
          {...elementProps}
          style={{
            ...props.style,
            ...(staticMotion.opacity !== undefined ? { opacity: staticMotion.opacity } : {}),
            ...(staticMotion.left !== undefined ? { left: staticMotion.left } : {}),
            ...(staticMotion.blur !== undefined ? { blur: staticMotion.blur } : {}),
            ...(staticMotion.scale !== undefined ||
            staticMotion.x !== undefined ||
            staticMotion.y !== undefined ||
            staticMotion.rotate !== undefined
              ? {
                  transform: {
                    ...props.style.transform,
                    ...(staticMotion.x !== undefined ? { translateX: staticMotion.x } : {}),
                    ...(staticMotion.y !== undefined ? { translateY: staticMotion.y } : {}),
                    ...(staticMotion.scale !== undefined ? { scale: staticMotion.scale } : {}),
                    ...(staticMotion.rotate !== undefined ? { rotate: staticMotion.rotate } : {}),
                  },
                }
              : {}),
          }}
        />
      ));
    }
    const effectiveEase = boxMotion.ease ?? boxMotion.propertyEases?.transform;
    return heard((elementProps) => (
      <motion.div
        {...elementProps}
        initial={kgxMotionInitial(boxMotion.initial)}
        animate={kgxMotionTarget(boxMotion.animate)}
        transition={{
          duration: boxMotion.durationMs / 1000,
          ...(boxMotion.delayMs !== undefined ? { delay: boxMotion.delayMs / 1000 } : {}),
          ...(effectiveEase ? { ease: kgxMotionEase(effectiveEase) } : {}),
          ...(boxMotion.times ? { times: [...boxMotion.times] } : {}),
          ...(boxMotion.repeat !== undefined ? { repeat: boxMotion.repeat } : {}),
          ...(boxMotion.repeatType ? { repeatType: boxMotion.repeatType } : {}),
        }}
      />
    ));
  }
  const transitionAnimate: Record<string, number> = {};
  if (style?.transitionMs && !context.viewport.reducedMotion) {
    if (style.opacity !== undefined) transitionAnimate.opacity = style.opacity;
    if (style.transform?.translateX !== undefined) transitionAnimate.x = style.transform.translateX;
    if (style.transform?.translateY !== undefined) transitionAnimate.y = style.transform.translateY;
    if (style.transform?.scale !== undefined) transitionAnimate.scale = style.transform.scale;
    if (style.transform?.scaleX !== undefined) transitionAnimate.scaleX = style.transform.scaleX;
    if (style.transform?.scaleY !== undefined) transitionAnimate.scaleY = style.transform.scaleY;
    if (style.transform?.rotateDeg !== undefined)
      transitionAnimate.rotate = style.transform.rotateDeg;
    if (typeof resolvedStyle.width === 'number') transitionAnimate.width = resolvedStyle.width;
    if (typeof resolvedStyle.height === 'number') transitionAnimate.height = resolvedStyle.height;
  }
  const hasTransitionAnimate = Object.keys(transitionAnimate).length > 0;
  const renderAnimatedOrPlain = hasTransitionAnimate
    ? (elementProps: Record<string, unknown>) => (
        <motion.div
          {...elementProps}
          initial={false}
          animate={transitionAnimate}
          transition={{ duration: (style?.transitionMs ?? 150) / 1000, ease: [0.22, 1, 0.36, 1] }}
        />
      )
    : undefined;
  if (layoutTransition !== undefined) {
    const { ref: _unusedRef, style: elementStyle, ...elementProps } = props;
    return (
      <KgxLayoutBox
        layoutTransition={layoutTransition}
        reducedMotion={context.viewport.reducedMotion}
        boxRef={boxRef}
        style={elementStyle}
        elementProps={elementProps}
      />
    );
  }
  if (boxProps.motionLayerRef && !boxProps.follows) {
    return (
      <KgxImperativeMotionBox
        initial={boxProps.motionLayer}
        motionLayerRef={boxProps.motionLayerRef}
        divProps={props}
        baseStyle={resolvedStyle}
        renderElement={
          hasPointerEvents
            ? (p) => (
                <KgxPointerBox
                  boxProps={boxProps}
                  divProps={p}
                  renderElement={renderAnimatedOrPlain}
                />
              )
            : renderAnimatedOrPlain
        }
      />
    );
  }
  if (hasPointerEvents) {
    return (
      <KgxPointerBox boxProps={boxProps} divProps={props} renderElement={renderAnimatedOrPlain} />
    );
  }
  return renderAnimatedOrPlain ? renderAnimatedOrPlain(props) : <div {...props} />;
}

const fieldRef = (ref: Ref<unknown> | undefined) =>
  ref ? (node: PublicInstance | null) => assignRef(ref, node) : undefined;

export const KGX_CONTENT_HOST: UiContentHost = {
  nativeInteractiveStates: true,
  portal: kgxPortal,
  renderProgressiveBlur,
  renderGlassRim: (props, context) => <KgxGlassRim props={props} context={context} />,
  renderPopover: (props, context) => <KgxPopover {...props} context={context} />,
  renderDialogFrame: renderKgxDialogFrame,
  renderScrollView: (props, context) => <KgxScrollView props={props} context={context} />,
  renderRangeInput: (props) => <KgxRange {...props} />,
  renderSelect: (props) => <KgxSelect props={props} />,
  renderImage: (props, context) => (
    <KgxImage image={props} style={styleFor(props.style, context)} />
  ),
  renderVideo: (props, context) => (
    <KgxVideo video={props} style={styleFor(props.style, context)} />
  ),
  renderCanvas: (props, context) => (
    <KgxCanvasMissing canvas={props} style={styleFor(props.style, context)} />
  ),
  renderBox: (boxProps, context) => {
    if (boxProps.onBoundsChange)
      return (
        <KgxMeasuredBounds
          props={boxProps}
          render={(props) => KGX_CONTENT_HOST.renderBox(props, context)}
        />
      );
    const { onPress, stopPropagation } = boxProps;
    return onPress || stopPropagation ? (
      <KgxPressArea
        onPress={onPress}
        stopPropagation={stopPropagation}
        render={(press) => renderKgxBox(boxProps, context, press)}
      />
    ) : (
      renderKgxBox(boxProps, context)
    );
  },
  renderDivider: ({ id, style, orientation, isDecorative }, context) => (
    <div
      testId={id}
      style={styleFor(style, context)}
      role={isDecorative === undefined ? undefined : isDecorative ? 'none' : 'separator'}
      aria-hidden={isDecorative || undefined}
      aria-orientation={isDecorative ? undefined : orientation}
    />
  ),
  renderText: (props, context) => <KgxText props={props} context={context} />,
  renderCode: ({ title, ariaLabel = title, ...props }, context) => (
    <KgxText props={{ ...props, ariaLabel }} context={context} />
  ),
  renderLink: ({ id, title, children, style, onPress }, context) => (
    <Button
      testId={id}
      role="link"
      aria-label={title}
      onClick={() => onPress?.()}
      style={{
        color: resolveColorToCss(colorToken('accent'), context.theme, false),
        ...styleFor(style, context),
        cursor: 'pointer',
      }}
    >
      {textScope(
        { ...style, typography: { color: colorToken('accent'), ...style?.typography } },
        children,
        context,
      )}
    </Button>
  ),
  renderHeading: ({ level, ...props }, context) => (
    <KgxText props={{ role: 'heading', ...props }} level={level} context={context} />
  ),
  renderTextInput: (props, context) => (
    <input
      testId={props.id}
      name={props.name}
      aria-label={props.ariaLabel}
      value={props.value}
      placeholder={props.placeholder}
      inputType={props.inputType}
      inputMode={props.inputMode}
      autoComplete={props.autoComplete}
      autoCapitalize={props.autoCapitalize}
      spellCheck={props.spellCheck}
      readOnly={props.disabled || props.readOnly}
      autoFocus={props.autoFocus}
      ref={fieldRef(props.inputRef)}
      theme={fieldThemeFor(props, context)}
      onChange={
        props.onChange && !props.disabled
          ? (event: EventPayload) => props.onChange?.(event.value?.slice(0, props.maxLength) ?? '')
          : undefined
      }
      onKeyDown={props.disabled ? undefined : kgxKeyHandler(props.onKeyDown)}
      onSubmit={props.disabled ? undefined : props.onSubmit}
      onFocus={props.disabled ? undefined : props.onFocus}
      onBlur={props.disabled ? undefined : props.onBlur}
      style={{
        color: resolveColorToCss(colorToken('textPrimary'), context.theme, false),
        lineHeight: fieldLine(props.style),
        ...styleFor(props.style, context),
        flexDirection: 'row',
        alignItems: 'center',
      }}
    />
  ),
  renderTextArea: (props, context) => (
    <textarea
      testId={props.id}
      name={props.name}
      aria-label={props.ariaLabel}
      value={props.value}
      placeholder={props.placeholder}
      spellCheck={props.spellCheck}
      minRows={props.rows ?? 4}
      maxRows={props.rows ?? 8}
      readOnly={props.disabled || props.readOnly}
      theme={fieldThemeFor(props, context)}
      ref={fieldRef(props.textAreaRef)}
      bareKeys={props.bareKeys}
      onChange={
        props.onChange && !props.disabled
          ? (event: EventPayload) => props.onChange?.(event.value ?? '')
          : undefined
      }
      onKeyDown={props.disabled ? undefined : kgxKeyHandler(props.onKeyDown)}
      onFocus={props.disabled ? undefined : props.onFocus}
      onBlur={props.disabled ? undefined : props.onBlur}
      style={{ lineHeight: fieldLine(props.style), ...styleFor(props.style, context) }}
    />
  ),
  renderCaret: ({ fontSize, lineHeight, beat, caretRef }, context) => (
    <caret
      ref={fieldRef(caretRef)}
      fontSize={fontSize}
      lineHeight={lineHeight}
      beat={beat}
      theme={nativeThemeFor(context)}
    />
  ),
  renderMirror: ({ source, style }, context) => (
    <mirror source={source} style={styleFor(style, context)} />
  ),
  renderPressable: (props, context) => <KgxPressable props={props} context={context} />,
  renderVector: (props, context) => <KgxVector props={props} context={context} />,
};
