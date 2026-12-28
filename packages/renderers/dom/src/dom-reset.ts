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

const NORMALIZE_STYLE_ATTR = 'data-kgx-dom-normalize';

/**
 * Extended zero-specificity (`:where(...)`) DOM normalization closing remaining browser UA
 * gaps vs. Taffy (`native`) and Yoga (`mobile`): flex-column container defaults (eliminates
 * HTML inline line-box struts), form control chrome (`input`, `select`, `textarea`),
 * UA table/dialog/list/code defaults, and baseline typography normalization.
 */
export const KGX_DOM_NORMALIZE_CSS = `
:where(*, *::before, *::after) {
  outline: none;
  outline-offset: 0;
  -webkit-tap-highlight-color: transparent;
}
:where(*:focus, *:focus-visible, *:focus-within) {
  outline: none;
  outline-offset: 0;
}
:where(html, body) {
  margin: 0;
  padding: 0;
  border: 0;
  min-height: 100%;
  font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Inter', system-ui, sans-serif;
  line-height: 1.4;
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
  /* Weights are drawn by the font. A font without italics is slanted, or emphasis would be lost. */
  font-synthesis: style;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
:where(
  div[data-kgx-kind],
  section[data-kgx-kind],
  header[data-kgx-kind],
  footer[data-kgx-kind],
  main[data-kgx-kind],
  aside[data-kgx-kind],
  nav[data-kgx-kind],
  article[data-kgx-kind],
  button[data-kgx-kind],
  form[data-kgx-kind]
):not(
  [hidden]:not([hidden='until-found']),
  [data-kgx-kind='text'],
  [data-kgx-kind='heading'],
  [data-kgx-kind='code'],
  [data-kgx-kind='scroll'],
  [data-kgx-kind='divider'],
  [data-kgx-kind='grid']
) {
  display: flex;
  flex-direction: column;
}
:where(p, blockquote, figure, figcaption, pre, dl, dd, dt, ul, ol, li, menu, dir, search, address, dialog, details, h1, h2, h3, h4, h5, h6, fieldset, legend) {
  margin: 0;
  padding: 0;
}
:where(menu, dir, ul, ol) {
  list-style: none;
}
:where(dialog) {
  max-width: none;
  max-height: none;
  color: inherit;
  background-color: transparent;
}
:where(th, td, caption) {
  padding: 0;
  text-align: inherit;
  vertical-align: inherit;
}
:where(table) {
  text-indent: 0;
  border-color: inherit;
}
:where(hr) {
  height: 0;
  color: inherit;
  border-top-width: 1px;
}
:where(img, svg, video, canvas, audio, iframe, embed, object) {
  display: block;
  max-width: 100%;
  vertical-align: middle;
}
:where(button, input, optgroup, select, textarea, meter, progress, [role='button'], [type='button'], [type='reset'], [type='submit']) {
  appearance: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  font-family: inherit;
  font-feature-settings: inherit;
  font-variation-settings: inherit;
  font-size: 100%;
  font-weight: inherit;
  line-height: inherit;
  letter-spacing: inherit;
  color: inherit;
  background: transparent;
  margin: 0;
  padding: 0;
  border: 0 solid transparent;
  border-radius: 0;
  box-shadow: none;
  outline: none;
  text-align: inherit;
}
:where(button, [role='button'], [type='button'], [type='reset'], [type='submit']) {
  vertical-align: middle;
}
:where(button::-moz-focus-inner, [type='button']::-moz-focus-inner, [type='reset']::-moz-focus-inner, [type='submit']::-moz-focus-inner) {
  border-style: none;
  padding: 0;
}
:where(input, textarea) {
  caret-color: var(--kgx-caret-color, currentColor);
}
:where([data-kgx-caret-hidden]) {
  caret-color: transparent !important;
}
/* Native inputs only fall back to caret-color/::selection; the focused DOM caret overlay
   paints width, glow, prismatic gradient and pulse/blink motion over the hidden caret. */
:where(*)::selection {
  background-color: var(--kgx-selection-color, rgba(124, 134, 255, 0.35));
  color: inherit;
}
:where(textarea) {
  resize: vertical;
  overflow: auto;
  vertical-align: top;
}
:where(input[type='search'])::-webkit-search-decoration,
:where(input[type='search'])::-webkit-search-cancel-button,
:where(input[type='search'])::-webkit-search-results-button,
:where(input[type='search'])::-webkit-search-results-decoration {
  -webkit-appearance: none;
  appearance: none;
}
:where(input[type='number'])::-webkit-inner-spin-button,
:where(input[type='number'])::-webkit-outer-spin-button {
  -webkit-appearance: none;
  appearance: none;
  height: auto;
  margin: 0;
}
:where(input[type='range'])::-webkit-slider-runnable-track,
:where(input[type='range'])::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
}
:where(input[type='color'])::-webkit-color-swatch-wrapper,
:where(input[type='color'])::-webkit-color-swatch {
  padding: 0;
  border: 0;
}
:where(input[type='file'])::-webkit-file-upload-button,
:where(input)::file-selector-button {
  appearance: none;
  -webkit-appearance: none;
  font: inherit;
  color: inherit;
  background: transparent;
  border: 0;
  margin: 0;
  padding: 0;
}
:where(input::-webkit-calendar-picker-indicator) {
  display: none;
  -webkit-appearance: none;
}
:where(select::-ms-expand) {
  display: none;
}
:where(code, kbd, samp, pre) {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 1em;
}
:where(pre) :where(code, kbd, samp) {
  font-family: inherit;
}
:where(sub, sup) {
  font-size: 75%;
  line-height: 0;
  position: relative;
  vertical-align: baseline;
}
:where(sup) {
  top: -0.5em;
}
:where(sub) {
  bottom: -0.25em;
}
:where(mark) {
  background-color: transparent;
  color: inherit;
}
:where(abbr[title]) {
  text-decoration: underline dotted;
}
:where([hidden]:not([hidden='until-found'])) {
  display: none;
}
`.trim();

/** Idempotently injects the extended cross-renderer DOM normalization rules into `<head>`. */
export function ensureDomNormalizeStyle(doc?: Document): void {
  const targetDoc = doc ?? (typeof document !== 'undefined' ? document : undefined);
  if (!targetDoc?.head) return;
  const existing = targetDoc.head.querySelector(`style[${NORMALIZE_STYLE_ATTR}]`);
  if (existing) {
    if (existing.textContent !== KGX_DOM_NORMALIZE_CSS) {
      existing.textContent = KGX_DOM_NORMALIZE_CSS;
    }
    return;
  }
  const style = targetDoc.createElement('style');
  style.setAttribute(NORMALIZE_STYLE_ATTR, '1');
  style.textContent = KGX_DOM_NORMALIZE_CSS;
  targetDoc.head.append(style);
}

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
  ensureDomNormalizeStyle(targetDoc);
  ensureDomScrollbarStyle(targetDoc);
}
