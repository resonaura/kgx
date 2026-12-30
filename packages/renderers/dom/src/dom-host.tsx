/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

import * as React from 'react';
import { DomTextCaret } from './dom-caret-bar.js';
import { useDomAccess } from './access/tree.js';
import { renderDomProgressiveBlur, renderDomVariableBlur } from './backdrop-blur.js';
import type {
  HostBoxProps,
  HostCanvasProps,
  HostCaretProps,
  HostCheckboxProps,
  HostCodeProps,
  HostDisclosureProps,
  HostDividerProps,
  HostFileInputProps,
  HostFormProps,
  HostGlassRimProps,
  HostHeadingProps,
  HostImageProps,
  HostLinkProps,
  HostPopoverProps,
  HostPressableProps,
  HostProgressiveBlurProps,
  HostRangeInputProps,
  HostScrollViewProps,
  HostSelectProps,
  HostTextAreaProps,
  HostTextInputProps,
  HostTextProps,
  HostVariableBlurProps,
  HostVectorProps,
  HostVideoProps,
  RenderContext,
  UiHostAdapter,
} from '@kgx/host';
import {
  BOX_SEMANTIC_TAG,
  buildDomBoxProps,
  collectDataAttrs,
  mergeSurfaceStyle,
  TEXT_SEMANTIC_TAG,
  keyHandler,
} from './dom-helpers.js';
import {
  DomCheckbox,
  DomFileInput,
  DomRangeInput,
  DomSelect,
  DomTextArea,
  DomTextInput,
} from './dom-inputs.js';
import { EMPTY_STYLE } from './dom-css.js';
import { DomGlassRim } from './dom-glass-rim.js';
import { DomCanvas, DomVector } from './dom-media.js';
import { DomVideo } from './video.js';
import { DomLayoutBox, DomMotionBox } from './dom-motion.js';
import { renderDomMirror } from './dom-mirror.js';
import { DomPopover } from './dom-popover.js';
import { DomScrollView } from './dom-scroll.js';
import { renderObservedDomBox } from './dom-wheel.js';
import { DomImage } from './image.js';
import { DomImperativeMotionBox } from './motion/imperative.js';
import { compileStyleToReactCss, renderSvgShaderDefs } from './react-dom.js';
import { DomShaderBox, DomShaderPressable } from './shader/dom-elements.js';

/** Sole HTML boundary for shared UI components in browsers and Electron. */
export class DomHostAdapter implements UiHostAdapter {
  readonly target = 'react-dom' as const;
  readonly renderMirror = renderDomMirror;
  readonly useAccess = useDomAccess;
  private readonly escapeStack: Array<() => void> = [];

  private readonly handleEscapeKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    const top = this.escapeStack[this.escapeStack.length - 1];
    if (!top) return;
    event.preventDefault();
    top();
  };

  renderBox(props: HostBoxProps, context: RenderContext): React.ReactElement {
    if (props.motionLayerRef) {
      return (
        <DomImperativeMotionBox props={props} render={(next) => this.renderBox(next, context)} />
      );
    }
    const observed = renderObservedDomBox(props, (next) => this.renderBox(next, context));
    if (observed) return observed;
    const compiled = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    const { style, shaderId, shaderBackdrop } = compiled;
    const mergedStyle = mergeSurfaceStyle(style, props.surfaceTokens);
    if (props.motion) {
      return (
        <DomMotionBox
          props={props}
          motion={props.motion}
          mergedStyle={mergedStyle}
          shaderId={shaderId}
          shaderBackdrop={shaderBackdrop}
          reducedMotion={context.viewport.reducedMotion}
        />
      );
    }
    if (props.layoutTransition !== undefined) {
      return (
        <DomLayoutBox
          props={props}
          layoutTransition={props.layoutTransition}
          mergedStyle={mergedStyle}
          shaderId={shaderId}
          shaderBackdrop={shaderBackdrop}
          reducedMotion={context.viewport.reducedMotion}
        />
      );
    }
    if (shaderBackdrop?.samplesBackdrop) {
      return (
        <DomShaderBox
          props={props}
          mergedStyle={mergedStyle}
          shaderId={shaderId}
          shaderBackdrop={shaderBackdrop}
        />
      );
    }
    const tag = BOX_SEMANTIC_TAG[props.semantic ?? 'box'];
    const elementProps = buildDomBoxProps(
      props,
      // A browser puts a legend on the edge of its group, outside its gaps, unless it floats.
      tag === 'legend' ? { float: 'left', ...mergedStyle } : mergedStyle,
      shaderId,
    );
    return tag === 'col'
      ? React.createElement(tag, elementProps)
      : React.createElement(tag, elementProps, props.children);
  }

  renderText(props: HostTextProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    const mergedStyle = mergeSurfaceStyle(style, props.surfaceTokens);
    const dataProps = collectDataAttrs(props.dataAttrs);
    const tag = TEXT_SEMANTIC_TAG[props.semantic ?? (props.asParagraph ? 'p' : 'span')];
    if (tag === 'br') {
      return React.createElement('br', { id: props.id, className: props.className });
    }
    return React.createElement(
      tag,
      {
        ref: props.textRef as React.Ref<HTMLElement> | undefined,
        id: props.id,
        htmlFor: props.htmlFor,
        dateTime: props.dateTime,
        className: props.className,
        style: mergedStyle,
        role: props.role,
        title: props.title,
        'aria-label': props.ariaLabel,
        'aria-hidden': props.ariaHidden,
        'aria-live': props.ariaLive,
        'data-kgx-kind': props.dataKind ?? 'text',
        ...dataProps,
      },
      props.children,
    );
  }

  renderHeading(props: HostHeadingProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    const dataProps = collectDataAttrs(props.dataAttrs);
    const tag = `h${props.level ?? 3}`;
    return React.createElement(
      tag,
      {
        ref: props.headingRef as React.Ref<HTMLHeadingElement> | undefined,
        id: props.id,
        title: props.title,
        tabIndex: props.tabIndex,
        className: props.className,
        style: { margin: 0, ...style },
        'data-kgx-kind': props.dataKind ?? 'heading',
        ...dataProps,
      },
      props.children,
    );
  }

  renderPressable(props: HostPressableProps, context: RenderContext): React.ReactElement {
    const compiled = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    const { style, shaderId, shaderBackdrop } = compiled;
    const mergedStyle = mergeSurfaceStyle(style, props.surfaceTokens);
    const dataProps = collectDataAttrs(props.dataAttrs);
    const renderButton = (buttonRef: React.Ref<HTMLButtonElement> | undefined) => (
      <button
        ref={buttonRef}
        id={props.id}
        type={props.type ?? 'button'}
        form={props.form}
        className={props.className}
        style={mergedStyle}
        role={props.role}
        title={props.title}
        tabIndex={props.tabIndex}
        disabled={props.disabled}
        aria-label={props.ariaLabel}
        aria-labelledby={props.ariaLabelledBy}
        aria-busy={props.ariaBusy}
        aria-current={props.ariaCurrent}
        aria-haspopup={props.ariaHasPopup}
        aria-checked={props.ariaChecked}
        aria-selected={props.ariaSelected}
        aria-pressed={props.ariaPressed}
        aria-expanded={props.ariaExpanded}
        aria-keyshortcuts={props.ariaKeyShortcuts}
        aria-controls={props.ariaControls}
        aria-activedescendant={props.ariaActiveDescendant}
        aria-required={props.ariaRequired}
        aria-invalid={props.ariaInvalid}
        data-kgx-kind={props.dataKind ?? 'button'}
        data-kgx-variant={props.dataVariant}
        data-kgx-shader={shaderId}
        {...dataProps}
        onMouseEnter={props.onPointerEnter}
        onMouseLeave={props.onPointerLeave}
        onPointerDown={props.onPointerDown}
        onPointerUp={props.onPointerUp}
        onFocus={props.onFocus}
        onBlur={props.onBlur}
        onContextMenu={
          props.onContextMenu || props.onSecondaryPress
            ? (event) => {
                props.onContextMenu?.(event);
                if (props.onSecondaryPress && !event.defaultPrevented) {
                  event.preventDefault();
                  props.onSecondaryPress();
                }
              }
            : undefined
        }
        onDoubleClick={props.disabled ? undefined : props.onDoublePress}
        onKeyDown={keyHandler(props.onKeyDown)}
        onKeyUp={keyHandler(props.onKeyUp)}
        onClick={
          props.disabled
            ? undefined
            : (event) => {
                if (props.stopPropagation) event.stopPropagation();
                props.onPress?.(event);
                props.onActivate?.({
                  source: !event.isTrusted
                    ? 'programmatic'
                    : event.detail > 0 && event.button === 0
                      ? 'pointer'
                      : 'keyboard',
                });
              }
        }
      >
        {props.children}
      </button>
    );
    if (shaderBackdrop?.samplesBackdrop) {
      return (
        <DomShaderPressable
          shaderBackdrop={shaderBackdrop}
          pressableRef={props.pressableRef}
          renderButton={renderButton}
        />
      );
    }
    return renderButton(props.pressableRef as React.Ref<HTMLButtonElement> | undefined);
  }

  renderRangeInput(props: HostRangeInputProps): React.ReactElement {
    return <DomRangeInput props={props} />;
  }

  renderTextInput(props: HostTextInputProps, context: RenderContext): React.ReactElement {
    return <DomTextInput props={props} context={context} />;
  }

  renderSelect(props: HostSelectProps, context: RenderContext): React.ReactElement {
    return <DomSelect props={props} context={context} />;
  }

  renderCheckbox(props: HostCheckboxProps, context: RenderContext): React.ReactElement {
    return <DomCheckbox props={props} context={context} />;
  }

  renderFileInput(props: HostFileInputProps, context: RenderContext): React.ReactElement {
    return <DomFileInput props={props} context={context} />;
  }

  renderScrollView(props: HostScrollViewProps, context: RenderContext): React.ReactElement {
    return <DomScrollView props={props} context={context} />;
  }

  renderImage(props: HostImageProps, context: RenderContext): React.ReactElement {
    return <DomImage props={props} context={context} />;
  }

  renderProgressiveBlur(props: HostProgressiveBlurProps, context: RenderContext) {
    return renderDomProgressiveBlur(props, context);
  }

  renderVariableBlur(props: HostVariableBlurProps, context: RenderContext) {
    return renderDomVariableBlur(props, context);
  }

  renderVector(props: HostVectorProps, context: RenderContext): React.ReactElement {
    return <DomVector props={props} context={context} />;
  }

  renderVideo(props: HostVideoProps, context: RenderContext): React.ReactElement {
    return <DomVideo props={props} context={context} />;
  }

  renderCanvas(props: HostCanvasProps, context: RenderContext): React.ReactElement {
    return <DomCanvas props={props} context={context} />;
  }

  renderLink(props: HostLinkProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    return (
      <a
        id={props.id}
        href={props.href}
        target={props.target}
        rel={props.rel}
        title={props.title}
        className={props.className}
        data-kgx-kind="link"
        style={style}
        onClick={
          props.onPress
            ? (event) => {
                event.preventDefault();
                props.onPress?.();
              }
            : undefined
        }
      >
        {props.children}
      </a>
    );
  }

  renderDivider(props: HostDividerProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    return (
      <hr
        id={props.id}
        className={props.className}
        data-kgx-kind="divider"
        role={
          props.isDecorative === undefined ? undefined : props.isDecorative ? 'none' : 'separator'
        }
        aria-hidden={props.isDecorative || undefined}
        aria-orientation={props.isDecorative ? undefined : props.orientation}
        style={{ border: 'none', margin: 0, ...style }}
      />
    );
  }

  renderCaret(props: HostCaretProps, context: RenderContext): React.ReactElement {
    return <DomTextCaret props={props} context={context} />;
  }

  renderTextArea(props: HostTextAreaProps, context: RenderContext): React.ReactElement {
    return <DomTextArea props={props} context={context} />;
  }

  renderForm(props: HostFormProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    return (
      <form
        id={props.id}
        className={props.className}
        noValidate={props.noValidate}
        data-kgx-kind="form"
        style={style}
        onSubmit={(event) => {
          event.preventDefault();
          props.onSubmit?.();
        }}
      >
        {props.children}
      </form>
    );
  }

  renderCode(props: HostCodeProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    if (props.block) {
      return (
        <pre
          id={props.id}
          title={props.title}
          aria-label={props.ariaLabel}
          className={props.className}
          data-kgx-kind="code-block"
          style={style}
        >
          <code>{props.children}</code>
        </pre>
      );
    }
    return (
      <code
        id={props.id}
        title={props.title}
        aria-label={props.ariaLabel}
        className={props.className}
        data-kgx-kind="code"
        style={style}
      >
        {props.children}
      </code>
    );
  }

  renderDisclosure(props: HostDisclosureProps, context: RenderContext): React.ReactElement {
    const { style } = compileStyleToReactCss(props.style ?? EMPTY_STYLE, context);
    return (
      <details
        id={props.id}
        className={props.className}
        open={props.defaultOpen}
        data-kgx-kind="disclosure"
        style={style}
        onToggle={
          props.onToggle ? (event) => props.onToggle?.(event.currentTarget.open) : undefined
        }
      >
        <summary>{props.summary}</summary>
        {props.children}
      </details>
    );
  }

  renderShaderDefs(registry: Parameters<typeof renderSvgShaderDefs>[0]): React.ReactElement | null {
    return renderSvgShaderDefs(registry);
  }

  renderPopover(props: HostPopoverProps, context: RenderContext): React.ReactElement {
    return <DomPopover props={props} context={context} />;
  }

  renderGlassRim(props: HostGlassRimProps, context: RenderContext): React.ReactElement | null {
    return <DomGlassRim props={props} context={context} />;
  }

  subscribeEscape(onEscape: () => void): () => void {
    if (typeof window === 'undefined') return () => undefined;
    const entry = () => onEscape();
    if (this.escapeStack.length === 0) window.addEventListener('keydown', this.handleEscapeKeyDown);
    this.escapeStack.push(entry);
    return () => {
      const index = this.escapeStack.lastIndexOf(entry);
      if (index !== -1) this.escapeStack.splice(index, 1);
      if (this.escapeStack.length === 0) {
        window.removeEventListener('keydown', this.handleEscapeKeyDown);
      }
    };
  }
}

export const DOM_HOST_ADAPTER: UiHostAdapter = new DomHostAdapter();
