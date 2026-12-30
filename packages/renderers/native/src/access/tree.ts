/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { useMemo } from 'react';
import {
  pressElement,
  readElements,
  sendKey,
  useKazumiGX,
  type MountedElement,
  type NativeRenderer,
} from '@kgx/react';
import { sentValues } from './moving.js';
import type { AccessNode, AccessStates, AccessTree } from '@kgx/host';

type Told = Readonly<Record<string, unknown>>;

const TYPES: Readonly<Record<string, string>> = { input: 'textbox', textarea: 'textbox' };
const NONE: readonly AccessNode[] = [];

const words = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
const count = (value: unknown): number | undefined =>
  typeof value === 'number' ? value : undefined;
const flag = (value: unknown): boolean | undefined =>
  value === undefined || value === null ? undefined : value !== false && value !== 'false';

function statesOf(told: Told): AccessStates {
  const kept: Partial<Record<keyof AccessStates, boolean>> = {};
  const say = (key: keyof AccessStates, value: boolean | undefined, only = false): void => {
    if (value === undefined || (only && !value)) return;
    kept[key] = value;
  };
  say('checked', flag(told['aria-checked']));
  say('selected', flag(told['aria-selected']) ?? flag(told['aria-current']));
  say('pressed', flag(told['aria-pressed']));
  say('expanded', flag(told['aria-expanded']));
  say('disabled', flag(told['disabled']) ?? flag(told['aria-disabled']), true);
  say('required', flag(told['aria-required']), true);
  say('invalid', flag(told['aria-invalid']), true);
  say('busy', flag(told['aria-busy']), true);
  say('modal', flag(told['aria-modal']), true);
  say('readOnly', flag(told['readOnly']), true);
  say('secret', told['inputType'] === 'password', true);
  say('opens', flag(told['aria-haspopup']), true);
  return kept;
}

const isRecord = (value: unknown): value is Told => typeof value === 'object' && value !== null;

/** Where the engine moves it to, while its style still tells where it came from. */
function movesTo(motion: unknown): number | undefined {
  if (!isRecord(motion)) return undefined;
  if (motion['isExit'] === true) return 0;
  const { animate } = motion;
  const opacity: unknown = isRecord(animate) ? animate['opacity'] : undefined;
  return count(Array.isArray(opacity) ? opacity.at(-1) : opacity);
}

/** What a layer that moves by itself was given last. */
function given(binds: unknown): number | undefined {
  const all: readonly unknown[] = Array.isArray(binds) ? binds : [binds];
  for (const one of all) {
    if (!isRecord(one) || one['property'] !== 'opacity') continue;
    const { sourceId } = one;
    return typeof sourceId === 'string' ? sentValues.get(sourceId) : undefined;
  }
  return undefined;
}

/** Not drawn, or not for anybody to use now. */
function gone({ props }: MountedElement): boolean {
  const told: Told = { ...props };
  if (flag(told['aria-hidden'])) return true;
  const { display, visibility, opacity, motionBind } = props.style ?? {};
  const seen = movesTo(told['motion']) ?? given(motionBind) ?? opacity;
  return display === 'none' || visibility === 'hidden' || seen === 0;
}

export function nodeOf(element: MountedElement): AccessNode | null {
  if (gone(element)) return null;
  const { id, type, props, bounds } = element;
  const told: Told = { ...props };
  const inside = element.children.map(nodeOf).filter((node) => node !== null);
  // The words of a text are elements of their own to the engine.
  const plain =
    type === 'text' &&
    inside.length > 0 &&
    inside.every(({ role, label, text, children }) => {
      return role === undefined && label === undefined && text !== undefined && children === NONE;
    });
  const text = plain ? words(inside.map((node) => node.text).join(' ')) : words(element.text);
  const children = plain || inside.length === 0 ? NONE : inside;
  const named = words(told['role']);
  const role = named === 'none' || named === 'presentation' ? undefined : (named ?? TYPES[type]);
  const label = words(told['aria-label']) ?? words(told['alt']) ?? words(told['placeholder']);
  if (role === undefined && label === undefined && text === undefined && children === NONE) {
    return null;
  }
  const secret = told['inputType'] === 'password';
  const value =
    words(told['aria-valuetext']) ??
    count(told['aria-valuenow'])?.toString() ??
    (secret || typeof told['value'] !== 'string' ? undefined : told['value']);
  const level = count(told['aria-level']);
  const live = told['aria-live'] ?? (role === 'alert' ? 'assertive' : undefined);
  const mark = words(told['testId']);
  return {
    id: String(id),
    ...(mark === undefined ? {} : { mark }),
    ...(role === undefined ? {} : { role }),
    ...(label === undefined ? {} : { label }),
    ...(text === undefined ? {} : { text }),
    ...(value === undefined ? {} : { value }),
    states: statesOf(told),
    ...(level === undefined ? {} : { level }),
    ...(live === 'polite' || live === 'assertive' ? { live } : {}),
    ...(typeof told['onClick'] === 'function' ? { presses: true } : {}),
    ...(told['tabIndex'] !== undefined && told['tabIndex'] !== -1 ? { focuses: true } : {}),
    ...(bounds && bounds.width > 0 && bounds.height > 0 ? { box: bounds } : {}),
    children,
  };
}

const NOTHING: AccessTree = {
  read: () => null,
  focused: () => null,
  focus: () => undefined,
  press: () => false,
  adjust: () => false,
  reveal: () => undefined,
};

/** In a page the engine draws into a canvas, whose corner is where its own places count from. */
function onPage(moved: (x: number, y: number) => void): () => void {
  const tell = ({ clientX, clientY, target }: PointerEvent): void => {
    if (!(target instanceof HTMLCanvasElement)) return;
    const { x, y } = target.getBoundingClientRect();
    moved(clientX - x, clientY - y);
  };
  document.addEventListener('pointermove', tell, true);
  return () => document.removeEventListener('pointermove', tell, true);
}

export function engineAccess(renderer: NativeRenderer): AccessTree {
  return {
    read: () => {
      const root = readElements(renderer);
      return root && nodeOf(root);
    },
    focused: () => renderer.getFocusedElementId?.()?.toString() ?? null,
    focus: (id) => renderer.focusElement?.(Number(id)),
    press: (id) => pressElement(renderer, Number(id)),
    adjust: (id, by) => sendKey(renderer, Number(id), by > 0 ? 'right' : 'left'),
    reveal: (id) => renderer.scrollIntoView?.(Number(id)),
    ...(typeof document === 'undefined' ? {} : { pointer: onPage }),
  };
}

/** What the engine painted last. */
export function useEngineAccess(): AccessTree {
  const { renderer } = useKazumiGX();
  return useMemo(() => (renderer ? engineAccess(renderer) : NOTHING), [renderer]);
}
