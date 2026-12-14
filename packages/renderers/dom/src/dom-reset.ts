/*
 * KazumiGX.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

const RESET_STYLE_ATTR = 'data-kgx-ui-reset';

/**
 * Zero-specificity (`:where(...)`) full browser UA reset for all semantic HTML tags
 * emitted by `@kgx/ui`'s DOM host adapter. Because `:where(...)` carries `(0, 0, 0)`
 * specificity, inline `@kgx/ui` styles and component/utility layers always win cleanly
 * without UA margins, button chrome, list bullets, or fieldset borders leaking through.
 */
export const KGX_DOM_RESET_CSS = `
@property --kgx-mask-from { syntax: '<percentage>'; inherits: false; initial-value: 0%; }
@property --kgx-mask-to { syntax: '<percentage>'; inherits: false; initial-value: 100%; }
@property --kgx-mask-top { syntax: '<number>'; inherits: false; initial-value: 1; }
@property --kgx-mask-right { syntax: '<number>'; inherits: false; initial-value: 1; }
@property --kgx-mask-bottom { syntax: '<number>'; inherits: false; initial-value: 1; }
@property --kgx-mask-left { syntax: '<number>'; inherits: false; initial-value: 1; }
:where(*, *::before, *::after) {
  box-sizing: border-box;
  border: 0 solid transparent;
}
:where(html, body) {
  margin: 0;
  padding: 0;
  -webkit-text-size-adjust: 100%;
}
:where(h1, h2, h3, h4, h5, h6, p, blockquote, figure, pre, dl, dd, ul, ol, hr, fieldset) {
  margin: 0;
}
:where(h1, h2, h3, h4, h5, h6) {
  font-size: inherit;
  font-weight: inherit;
}
:where(ul, ol) {
  list-style: none;
  padding: 0;
}
:where(fieldset, legend) {
  padding: 0;
}
:where(button, input, select, textarea) {
  font: inherit;
  letter-spacing: inherit;
  color: inherit;
  background-color: transparent;
  margin: 0;
  padding: 0;
}
:where(button, [role='button']) {
  appearance: none;
  -webkit-appearance: none;
  text-align: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
:where(button:disabled, input:disabled, select:disabled, textarea:disabled) {
  cursor: default;
}
:where(a) {
  color: inherit;
  text-decoration: none;
}
:where(img, svg, video, canvas, audio, iframe) {
  display: block;
  max-width: 100%;
}
:where(svg) {
  flex-shrink: 0;
}
:where(table) {
  border-collapse: collapse;
  border-spacing: 0;
}
:where(th) {
  text-align: inherit;
  font-weight: inherit;
}
:where(small) {
  font-size: inherit;
}
:where(strong, b) {
  font-weight: 600;
}
:where(i, em) {
  font-style: normal;
}
:where(summary) {
  list-style: none;
  cursor: pointer;
}
:where(summary::-webkit-details-marker) {
  display: none;
}
`.trim();

/** KGX addition: a themed placeholder colour, set per input through `--kgx-placeholder`. */
export const KGX_DOM_PLACEHOLDER_CSS =
  ':where([data-kgx-placeholder])::placeholder { color: var(--kgx-placeholder); }';

/**
 * KGX addition: one keyframe for every `shadowPulse`. Each element sets its own ends through
 * `--kgx-pulse-from` and `--kgx-pulse-to`, so no per-element rule is generated.
 */
export const KGX_DOM_PULSE_CSS =
  '@keyframes kgx-shadow-pulse { from { box-shadow: var(--kgx-pulse-from); } to { box-shadow: var(--kgx-pulse-to); } }';

const SCROLLBAR_STYLE_ATTR = 'data-kgx-scrollbar-css';

/** KGX addition: hide native browser scrollbars and animate custom scrollbar pills smoothly. */
export const KGX_DOM_SCROLLBAR_CSS = `:where([data-kgx-scroll-viewport='true'], [data-kgx-kind='scroll']) {
  scrollbar-width: none;
  -ms-overflow-style: none;
}
:where([data-kgx-scroll-viewport='true'], [data-kgx-kind='scroll'])::-webkit-scrollbar {
  display: none;
  width: 0;
  height: 0;
}
:where([data-kgx-kind='scrollbar-thumb-pill'], [data-kgx-kind='scrollbar-track']) {
  transition: width 180ms cubic-bezier(0.22, 1, 0.36, 1), height 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms cubic-bezier(0.22, 1, 0.36, 1), background-color 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 180ms cubic-bezier(0.22, 1, 0.36, 1);
}
@media (prefers-reduced-motion: reduce) {
  :where([data-kgx-kind='scrollbar-thumb-pill'], [data-kgx-kind='scrollbar-track']) {
    transition: none;
  }
}`;

/** What `ensureDomResetStyle` injects: the Haus reset, then KGX additions. */
export const DOM_RESET_STYLESHEET = `${KGX_DOM_RESET_CSS}\n${KGX_DOM_PLACEHOLDER_CSS}\n${KGX_DOM_PULSE_CSS}`;

/** Idempotently appends the custom-scrollbar native-hiding stylesheet into `<head>`. */
export function ensureDomScrollbarStyle(doc?: Document): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc?.head) return;
  if (targetDoc.head.querySelector(`style[${SCROLLBAR_STYLE_ATTR}]`)) return;
  const style = targetDoc.createElement('style');
  style.setAttribute(SCROLLBAR_STYLE_ATTR, '1');
  style.textContent = KGX_DOM_SCROLLBAR_CSS;
  targetDoc.head.append(style);
}

/** Idempotently prepends the zero-specificity `@kgx/ui` DOM tag reset into `<head>`. */
export function ensureDomResetStyle(doc?: Document): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc?.head) return;
  if (!targetDoc.head.querySelector(`style[${RESET_STYLE_ATTR}]`)) {
    const style = targetDoc.createElement('style');
    style.setAttribute(RESET_STYLE_ATTR, '1');
    style.textContent = DOM_RESET_STYLESHEET;
    targetDoc.head.prepend(style);
  }
  ensureDomScrollbarStyle(targetDoc);
}
