/* @jsxImportSource @kgx/react */
/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  EventPayload,
  InteractiveEvent,
  KeyEvent,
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
import type { HostKeyEvent, UiContentHost } from '@kgx/host';
import { assignRef } from '@kgx/host';
import { KgxCanvasMissing } from './canvas.js';
import { renderKgxDialogFrame } from './dialog-frame.js';
import { KgxSelect } from './select.js';
import { KgxGlassRim } from './glass-rim.js';
import { KgxLayoutBox } from './layout-motion.js';
import { KgxImperativeMotionBox, KgxPointerBox } from './motion-layer.js';
import { KgxPopover } from './popover.js';
import { renderKgxPressable } from './pressable.js';
import { KgxScrollView } from './scroll-view.js';
import { styleFor } from './style.js';
import { KgxVector } from './shape.js';
import { KgxVideo } from './video.js';
import { KgxImage } from './image/sample.js';
import { KgxMeasuredBounds } from './layout/bounds.js';
import { nativeThemeFor } from './input-theme.js';
import { motion } from '@kgx/react';
import { renderProgressiveBlur } from './progressive-blur.js';
import { KgxRange } from './range.js';

function kgxSecondaryHandler(onSecondaryPress?: () => void) {
  if (!onSecondaryPress) return undefined;
  return (event: EventPayload) => {
    if (event.isRightClick || event.button === 2) onSecondaryPress();
  };
}

function kgxKeyHandler(onKeyDown?: (event: HostKeyEvent) => void) {
  if (!onKeyDown) return undefined;
  return (event: KeyEvent) => {
    onKeyDown({
      key: event.key ?? '',
      altKey: event.modifiers?.alt ?? false,
      shiftKey: event.modifiers?.shift ?? false,
      ctrlKey: event.modifiers?.ctrl ?? false,
      metaKey: event.modifiers?.cmd ?? false,
      target: event.elementId,
      currentTarget: event.elementId,
      preventDefault: () => event.preventDefault(),
      stopPropagation: () => event.stopPropagation(),
    });
  };
}

function kgxMotionEase(ease: UiMotionEase | undefined): MotionEase | undefined {
  if (!ease) return undefined;
  return Array.isArray(ease) ? [ease[0], ease[1], ease[2], ease[3]] : (ease as MotionEase);
}

function kgxMotionValue(value: UiMotionValue, scale = 1): MotionTargetValue {
  if (typeof value === 'number') return value * scale;
  return value.map((item) => (typeof item === 'number' ? item * scale : item));
}

function kgxMotionInitial(initial: UiMotionSpec['initial']): MotionStyle | false | undefined {
  if (initial === undefined) return false;
  if (initial === false) return false;
  return {
    ...initial,
    ...(initial.blur !== undefined ? { blur: initial.blur * 0.5 } : {}),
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
  if (animate.blur !== undefined) out.blur = kgxMotionValue(animate.blur, 0.5);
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
  const endBlur = end(motion.animate.blur);
  return {
    opacity: end(motion.animate.opacity),
    left: end(motion.animate.left),
    x: end(motion.animate.x),
    y: end(motion.animate.y),
    scale: end(motion.animate.scale),
    scaleX: end(motion.animate.scaleX),
    scaleY: end(motion.animate.scaleY),
    rotate: end(motion.animate.rotate),
    blur: endBlur !== undefined ? endBlur * 0.5 : undefined,
  };
}

export const KGX_CONTENT_HOST: UiContentHost = {
  nativeInteractiveStates: true,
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
    const {
      children,
      style,
      motion: boxMotion,
      layoutTransition,
      id,
      ariaLabel,
      ariaLevel,
      role,
      tabIndex,
      boxRef,
      onPress,
      onBackdropPress,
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
    const resolvedStyle = styleFor(style, context);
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
            role,
            ariaLabel,
            style,
            hideScrollBar: true,
            isEnabled: false,
            orientation: canX && !canY ? 'horizontal' : 'vertical',
            scrollPolicy: canX && canY ? 'both' : canX ? 'horizontal' : 'vertical',
            scrollRef: boxRef,
            onScroll: boxProps.onScroll
              ? () => boxProps.onScroll?.({ scrollTop: 0, scrollLeft: 0 })
              : undefined,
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
      tabIndex,
      'aria-label': ariaLabel,
      'aria-level': ariaLevel,
      role: role ?? (ariaLabel ? 'group' : undefined),
      onClick: onPress ?? onBackdropPress,
      onAuxClick: kgxSecondaryHandler(onSecondaryPress),
      onKeyDown: kgxKeyHandler(onKeyDown),
      onMouseEnter: onPointerEnter,
      onMouseLeave: onPointerLeave,
      onScroll: onWheelEvent
        ? (event: InteractiveEvent) => {
            onWheelEvent({
              deltaX: event.deltaX ?? 0,
              deltaY: -(event.deltaY ?? 0),
              deltaMode: event.precise ? 0 : 1,
              clientX: event.x ?? 0,
              clientY: event.y ?? 0,
              preventDefault: () => event.preventDefault?.(),
              stopPropagation: () => event.stopPropagation?.(),
            });
          }
        : undefined,
      onLayout: onLayout
        ? (event: EventPayload) => {
            if (typeof event.width === 'number' && typeof event.height === 'number')
              onLayout({ width: event.width, height: event.height });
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
    if (boxMotion) {
      if (context.viewport.reducedMotion) {
        const staticMotion = kgxStaticMotionStyle(boxMotion);
        return (
          <div
            {...props}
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
        );
      }
      const effectiveEase = boxMotion.ease ?? boxMotion.propertyEases?.transform;
      return (
        <motion.div
          {...props}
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
      );
    }
    const transitionAnimate: Record<string, number> = {};
    if (style?.transitionMs && !context.viewport.reducedMotion) {
      if (style.opacity !== undefined) transitionAnimate.opacity = style.opacity;
      if (style.transform?.translateX !== undefined)
        transitionAnimate.x = style.transform.translateX;
      if (style.transform?.translateY !== undefined)
        transitionAnimate.y = style.transform.translateY;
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
    const hasPointerEvents = Boolean(
      onPointerDown ||
      onPointerDownEvent ||
      onPointerMoveEvent ||
      onPointerUpEvent ||
      onPointerCancel,
    );
    if (boxProps.motionLayerRef) {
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
  renderText: ({ id, children, style, role, ariaLabel }, context) => {
    const typography = style?.typography;
    const singleLine = Boolean(typography?.truncate) || typography?.maxLines === 1;
    return (
      <text
        testId={id}
        role={role}
        aria-label={ariaLabel}
        style={{
          color: resolveColorToCss(colorToken('textPrimary'), context.theme, false),
          ...styleFor(style, context),
          ...(singleLine
            ? {
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                lineClamp: 1,
              }
            : {
                ...(typography?.whiteSpace === 'nowrap' || typography?.whiteSpace === 'pre'
                  ? { whiteSpace: 'nowrap' }
                  : {}),
                ...(typography?.maxLines && typography.maxLines > 1
                  ? { lineClamp: typography.maxLines }
                  : {}),
              }),
        }}
      >
        {children}
      </text>
    );
  },
  renderCode: ({ id, ariaLabel, title, children, style }, context) => (
    <text
      testId={id}
      aria-label={ariaLabel ?? title}
      style={{
        color: resolveColorToCss(colorToken('textPrimary'), context.theme, false),
        ...styleFor(style, context),
      }}
    >
      {children}
    </text>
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
      {children}
    </Button>
  ),
  renderHeading: ({ id, level, children, style }, context) => (
    <text testId={id} role="heading" aria-level={level} style={styleFor(style, context)}>
      {children}
    </text>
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
      theme={nativeThemeFor(context)}
      onChange={
        props.onChange && !props.disabled
          ? (event: EventPayload) => props.onChange?.(event.value?.slice(0, props.maxLength) ?? '')
          : undefined
      }
      onSubmit={props.disabled ? undefined : props.onSubmit}
      onFocus={props.disabled ? undefined : props.onFocus}
      onBlur={props.disabled ? undefined : props.onBlur}
      style={{
        color: resolveColorToCss(colorToken('textPrimary'), context.theme, false),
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
      theme={nativeThemeFor(context)}
      onChange={
        props.onChange && !props.disabled
          ? (event: EventPayload) => props.onChange?.(event.value ?? '')
          : undefined
      }
      style={styleFor(props.style, context)}
    />
  ),
  renderPressable: renderKgxPressable,
  renderVector: (props, context) => <KgxVector props={props} context={context} />,
};
