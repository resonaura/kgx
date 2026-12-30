/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import {
  assignRef,
  type HostCanvasProps,
  type HostVectorProps,
  type RenderContext,
} from '@kgx/host';
import { collectDataAttrs, mergeSurfaceStyle } from './dom-helpers.js';
import {
  hearCanvasPress,
  wrapSurfacePointerEvent,
  type RawPointerEventLike,
} from './dom-pointer.js';
import { compileStyleToReactCss } from './react-dom.js';
export { wrapSurfacePointerEvent, type RawPointerEventLike };

function renderPathElement(
  entry: NonNullable<HostVectorProps['paths']>[number],
  idx: number,
  rootFill?: string,
  rootStroke?: string,
): React.ReactElement {
  const fill =
    entry.fill !== undefined
      ? entry.fill
      : rootFill !== undefined || rootStroke !== undefined
        ? undefined
        : entry.stroke
          ? 'none'
          : 'currentColor';
  return (
    <path
      key={`p-${idx}`}
      ref={entry.pathRef as React.Ref<SVGPathElement> | undefined}
      d={entry.d}
      fill={fill}
      fillRule={entry.fillRule}
      clipRule={entry.clipRule}
      stroke={entry.stroke}
      strokeWidth={entry.strokeWidth}
      strokeLinecap={entry.strokeLinecap}
      strokeLinejoin={entry.strokeLinejoin}
      strokeMiterlimit={entry.strokeMiterlimit}
      vectorEffect={entry.vectorEffect}
      opacity={entry.opacity}
      transform={entry.transform}
      className={entry.className}
    />
  );
}

export function DomVector({
  props,
  context,
}: {
  readonly props: HostVectorProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const { style } = compileStyleToReactCss(props.style ?? {}, context);
  const mergedStyle = mergeSurfaceStyle(style, props.surfaceTokens);

  if (props.rawSvgMarkup !== undefined) {
    const size = (value: number | string) => (typeof value === 'number' ? `${value}px` : value);
    const dimStyle: React.CSSProperties = {
      ...(props.width === undefined ? {} : { width: size(props.width) }),
      ...(props.height === undefined ? {} : { height: size(props.height) }),
    };
    return (
      <span
        id={props.id}
        className={props.className}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          ...(props.stroke ? { color: props.stroke } : {}),
          ...dimStyle,
          ...mergedStyle,
        }}
        role={props.role}
        aria-label={props.ariaLabel}
        aria-hidden={props.ariaHidden}
        data-kgx-kind="vector-markup"
        dangerouslySetInnerHTML={{ __html: props.rawSvgMarkup }}
      />
    );
  }

  const pathsList = props.paths ?? [];
  const hasGroup =
    Boolean(props.groupRef) ||
    Boolean(props.groupMaskId) ||
    Boolean(props.groupTransform) ||
    Boolean(props.innerGroupTransform);
  const groupedPaths = hasGroup
    ? pathsList.filter((p) => p.inGroup !== false && !p.afterGroup)
    : [];
  const afterGroupPaths = hasGroup ? pathsList.filter((p) => p.afterGroup) : [];
  const standalonePaths = hasGroup
    ? pathsList.filter((p) => p.inGroup === false && !p.afterGroup)
    : pathsList;
  const groupedRects = hasGroup ? (props.rects ?? []).filter((r) => r.inGroup !== false) : [];
  const standaloneRects = hasGroup
    ? (props.rects ?? []).filter((r) => r.inGroup === false)
    : (props.rects ?? []);

  const renderRect = (rect: NonNullable<HostVectorProps['rects']>[number], idx: number) => (
    <rect
      key={`r-${idx}`}
      x={rect.x}
      y={rect.y}
      width={rect.width}
      height={rect.height}
      rx={rect.rx}
      ry={rect.ry}
      fill={rect.fill}
      stroke={rect.stroke}
      strokeWidth={rect.strokeWidth}
      strokeLinecap={rect.strokeLinecap}
      strokeLinejoin={rect.strokeLinejoin}
      opacity={rect.opacity}
      transform={rect.transform}
      className={rect.className}
      clipPath={rect.clipPathId ? `url(#${rect.clipPathId})` : undefined}
      style={rect.styleWidth !== undefined ? { width: rect.styleWidth } : undefined}
    />
  );

  const circlesNode = props.circles?.length ? (
    props.circleGroupClassName ? (
      <g className={props.circleGroupClassName}>
        {props.circles.map((c, idx) => (
          <circle
            key={`c-${idx}`}
            cx={c.cx}
            cy={c.cy}
            r={c.r}
            fill={c.fill}
            stroke={c.stroke}
            strokeWidth={c.strokeWidth}
            strokeLinecap={c.strokeLinecap}
            strokeLinejoin={c.strokeLinejoin}
            transform={c.transform}
            strokeDasharray={c.strokeDasharray}
            strokeDashoffset={c.strokeDashoffset}
            className={c.className}
            style={c.opacity !== undefined ? { opacity: c.opacity } : undefined}
          />
        ))}
      </g>
    ) : (
      props.circles.map((c, idx) => (
        <circle
          key={`c-${idx}`}
          cx={c.cx}
          cy={c.cy}
          r={c.r}
          fill={c.fill}
          stroke={c.stroke}
          strokeWidth={c.strokeWidth}
          strokeLinecap={c.strokeLinecap}
          strokeLinejoin={c.strokeLinejoin}
          transform={c.transform}
          strokeDasharray={c.strokeDasharray}
          strokeDashoffset={c.strokeDashoffset}
          className={c.className}
          style={c.opacity !== undefined ? { opacity: c.opacity } : undefined}
        />
      ))
    )
  ) : null;

  const hasDefs =
    Boolean(props.linearGradient) ||
    Boolean(props.clipPaths?.length) ||
    Boolean(props.masks?.length);

  const innerGroupContent = (
    <>
      {groupedPaths.map((p, idx) => renderPathElement(p, idx, props.fill, props.stroke))}
      {groupedRects.map(renderRect)}
    </>
  );

  return (
    <svg
      ref={props.svgRef as React.Ref<SVGSVGElement> | undefined}
      id={props.id}
      width={props.width}
      height={props.height}
      viewBox={`${props.viewX ?? 0} ${props.viewY ?? 0} ${props.viewWidth} ${props.viewHeight}`}
      preserveAspectRatio={props.preserveAspectRatio}
      shapeRendering={props.shapeRendering}
      fill={props.fill}
      stroke={props.stroke}
      strokeWidth={props.strokeWidth}
      strokeLinecap={props.strokeLinecap}
      strokeLinejoin={props.strokeLinejoin}
      role={props.ariaHidden ? undefined : (props.role ?? 'img')}
      tabIndex={props.tabIndex}
      aria-label={props.ariaLabel}
      aria-hidden={props.ariaHidden}
      aria-valuemin={props.ariaValueMin}
      aria-valuemax={props.ariaValueMax}
      aria-valuenow={props.ariaValueNow}
      aria-valuetext={props.ariaValueText}
      aria-disabled={props.ariaDisabled}
      focusable={props.focusable === false ? 'false' : undefined}
      className={props.className}
      data-kgx-kind="vector"
      style={mergedStyle}
      onPointerDown={
        props.onPointerDownEvent
          ? (event) => props.onPointerDownEvent?.(wrapSurfacePointerEvent(event))
          : undefined
      }
      onPointerMove={
        props.onPointerMoveRatio || props.onPointerMoveEvent
          ? (event) => {
              if (props.onPointerMoveRatio) {
                const bounds = event.currentTarget.getBoundingClientRect();
                const rx = bounds.width > 0 ? (event.clientX - bounds.left) / bounds.width : 0;
                const ry = bounds.height > 0 ? (event.clientY - bounds.top) / bounds.height : 0;
                props.onPointerMoveRatio(rx, ry);
              }
              if (props.onPointerMoveEvent) {
                props.onPointerMoveEvent(wrapSurfacePointerEvent(event));
              }
            }
          : undefined
      }
      onPointerUp={
        props.onPointerUpEvent
          ? (event) => props.onPointerUpEvent?.(wrapSurfacePointerEvent(event))
          : undefined
      }
      onPointerCancel={props.onPointerCancel}
      onKeyDown={
        props.onKeyDown
          ? (event) =>
              props.onKeyDown?.({
                key: event.key,
                target: event.target,
                currentTarget: event.currentTarget,
                preventDefault: () => event.preventDefault(),
                stopPropagation: () => event.stopPropagation(),
              })
          : undefined
      }
    >
      {hasDefs && (
        <defs>
          {props.linearGradient && (
            <linearGradient id={props.linearGradient.id} x1="0" x2="0" y1="0" y2="1">
              <stop
                offset="0%"
                stopColor={props.linearGradient.color}
                stopOpacity={props.linearGradient.topOpacity}
              />
              <stop
                offset="100%"
                stopColor={props.linearGradient.color}
                stopOpacity={props.linearGradient.bottomOpacity}
              />
            </linearGradient>
          )}
          {props.clipPaths?.map((cp) => (
            <clipPath key={cp.id} id={cp.id}>
              <path d={cp.path} />
            </clipPath>
          ))}
          {props.masks?.map((m) => (
            <mask
              key={m.id}
              id={m.id}
              maskUnits="userSpaceOnUse"
              maskContentUnits="userSpaceOnUse"
              style={{ maskType: 'luminance' }}
              x="0"
              y="0"
              width={m.width}
              height={m.height}
            >
              <rect width={m.width} height={m.height} fill="white" />
              <path
                className={m.cutoutClassName}
                d={m.cutoutPath}
                fill="black"
                stroke="black"
                strokeWidth={m.cutoutStrokeWidth ?? 2}
                strokeLinejoin="round"
              />
            </mask>
          ))}
        </defs>
      )}
      {props.background && (
        <rect
          width={props.viewWidth}
          height={props.viewHeight}
          fill={props.background}
          rx={props.backgroundRadius ?? 0}
        />
      )}
      {props.lines?.map((line, idx) => (
        <line
          key={`l-${idx}`}
          x1={line.x1}
          x2={line.x2}
          y1={line.y1}
          y2={line.y2}
          stroke={line.stroke}
          strokeWidth={line.strokeWidth}
          strokeLinecap={line.strokeLinecap}
          strokeLinejoin={line.strokeLinejoin}
          opacity={line.opacity}
          className={line.className}
        />
      ))}
      {standaloneRects.map(renderRect)}
      {hasGroup ? (
        <g
          ref={props.groupRef as React.Ref<SVGGElement> | undefined}
          mask={props.groupMaskId ? `url(#${props.groupMaskId})` : undefined}
          transform={props.groupTransform}
        >
          {props.innerGroupTransform ? (
            <g transform={props.innerGroupTransform}>{innerGroupContent}</g>
          ) : (
            innerGroupContent
          )}
          {standalonePaths.map((p, idx) => renderPathElement(p, idx, props.fill, props.stroke))}
        </g>
      ) : (
        standalonePaths.map((p, idx) => renderPathElement(p, idx, props.fill, props.stroke))
      )}
      {afterGroupPaths.map((p, idx) => renderPathElement(p, idx, props.fill, props.stroke))}
      {circlesNode}
      {props.texts?.map((t, idx) => (
        <text
          key={`t-${idx}`}
          x={t.x}
          y={t.y}
          className={t.className}
          // The name of a picture says what it is; its letters would be read once more.
          aria-hidden={props.role === 'img' && props.ariaLabel ? true : undefined}
          fontSize={t.size}
          fontWeight={t.weight}
          textAnchor={t.anchor}
          {...(t.size === undefined && t.fill === undefined
            ? {}
            : { fill: t.fill ?? 'currentColor', stroke: 'none' })}
        >
          {t.content}
        </text>
      ))}
    </svg>
  );
}

export function DomCanvas({
  props,
  context,
}: {
  readonly props: HostCanvasProps;
  readonly context: RenderContext;
}): React.ReactElement {
  const { style } = compileStyleToReactCss(props.style ?? {}, context);
  const mergedStyle = mergeSurfaceStyle(style, props.surfaceTokens);
  const dataProps = collectDataAttrs(props.dataAttrs);
  const internalRef = React.useRef<HTMLCanvasElement | null>(null);
  const onLayoutRef = React.useRef(props.onLayout);
  onLayoutRef.current = props.onLayout;
  const onCanvasReadyRef = React.useRef(props.onCanvasReady);
  onCanvasReadyRef.current = props.onCanvasReady;
  const onWheelEventRef = React.useRef(props.onWheelEvent);
  onWheelEventRef.current = props.onWheelEvent;
  const preventWheelScrollRef = React.useRef(Boolean(props.preventWheelScroll));
  preventWheelScrollRef.current = Boolean(props.preventWheelScroll);

  const setRef = React.useCallback(
    (node: HTMLCanvasElement | null) => {
      const prev = internalRef.current;
      internalRef.current = node;
      assignRef(props.canvasRef, node);
      if (prev !== node) onCanvasReadyRef.current?.(node);
    },
    [props.canvasRef],
  );

  const hasLayout = Boolean(props.onLayout);
  const hasWheel = Boolean(props.onWheelEvent);
  const preventWheel = Boolean(props.preventWheelScroll);

  React.useEffect(() => {
    const node = internalRef.current;
    if (!node || !hasLayout) return;
    let prevW = -1;
    let prevH = -1;
    const report = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0 && (rect.width !== prevW || rect.height !== prevH)) {
        prevW = rect.width;
        prevH = rect.height;
        onLayoutRef.current?.({ width: rect.width, height: rect.height });
      }
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => report());
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasLayout]);

  // Attach a non-passive native wheel listener so `preventDefault()` actually blocks
  // enclosing page/scroll-container scrolling in Chromium, Safari, and Electron.
  React.useEffect(() => {
    const node = internalRef.current;
    if (!node || (!hasWheel && !preventWheel)) return;
    const onNativeWheel = (event: WheelEvent) => {
      if (preventWheelScrollRef.current) {
        event.preventDefault();
        event.stopPropagation();
      }
      onWheelEventRef.current?.({
        deltaX: event.deltaX,
        deltaY: event.deltaY,
        deltaMode: event.deltaMode,
        zooms: event.ctrlKey || event.metaKey,
        altKey: event.altKey,
        shiftKey: event.shiftKey,
        clientX: event.clientX,
        clientY: event.clientY,
        preventDefault: () => event.preventDefault(),
        stopPropagation: () => event.stopPropagation(),
      });
    };
    node.addEventListener('wheel', onNativeWheel, { passive: false });
    return () => node.removeEventListener('wheel', onNativeWheel);
  }, [hasWheel, preventWheel]);

  const wrapPointer = (cb: HostCanvasProps['onPointerDownEvent']) =>
    cb ? (event: RawPointerEventLike) => cb(wrapSurfacePointerEvent(event)) : undefined;

  return (
    <canvas
      ref={setRef}
      id={props.id}
      width={props.width}
      height={props.height}
      className={props.className}
      style={mergedStyle}
      role={props.role}
      tabIndex={props.tabIndex}
      aria-hidden={props.ariaHidden}
      aria-label={props.ariaLabel}
      aria-valuemin={props.ariaValueMin}
      aria-valuemax={props.ariaValueMax}
      aria-valuenow={props.ariaValueNow}
      aria-valuetext={props.ariaValueText}
      data-kgx-kind="canvas"
      {...dataProps}
      onPointerEnter={props.onPointerEnter}
      onPointerLeave={props.onPointerLeave}
      onPointerDown={(event) => hearCanvasPress(props, event)}
      onPointerMove={wrapPointer(props.onPointerMoveEvent)}
      onPointerUp={wrapPointer(props.onPointerUpEvent)}
      onPointerCancel={props.onPointerCancel}
      onClick={
        props.onClickRatio
          ? (event) => {
              const bounds = event.currentTarget.getBoundingClientRect();
              const rx = bounds.width > 0 ? (event.clientX - bounds.left) / bounds.width : 0;
              const ry = bounds.height > 0 ? (event.clientY - bounds.top) / bounds.height : 0;
              props.onClickRatio?.(rx, ry);
            }
          : undefined
      }
      onKeyDown={
        props.onKeyDown
          ? (event) =>
              props.onKeyDown?.({
                key: event.key,
                target: event.target,
                currentTarget: event.currentTarget,
                preventDefault: () => event.preventDefault(),
                stopPropagation: () => event.stopPropagation(),
              })
          : undefined
      }
    />
  );
}
