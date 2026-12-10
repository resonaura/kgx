/* SPDX-License-Identifier: GPL-3.0-or-later. Copyright © 2026 Andrii Vynohradov. */

import { Children, Component, createRef, isValidElement, type ReactNode } from 'react';
import { px, type UiStyleSpec } from '@kgx/ir';
import { composeStyles } from '../styles/sheet.js';
import { Box } from '../primitives/elements.js';

type Entry = { key: string; node: ReactNode; leaving: boolean };
export interface PresenceGridProps {
  readonly children: ReactNode;
  /** The grid itself (columns, gaps); the presence grid only adds what its motion needs. */
  readonly className?: string;
  readonly style?: UiStyleSpec;
}
type State = { entries: Entry[] };
type Position = { left: number; top: number; width: number; height: number; opacity: string };
type Snapshot = { height: number; positions: Map<string, Position>; focused?: string } | null;

const DURATION = 400;
const LEAVE_DURATION = 300;
const EASING = 'cubic-bezier(.22,.8,.22,1)';
/** Inline geometry a leaving item floats on; cleared again if the key returns. */
const FLOAT = ['left', 'top', 'width', 'height'] as const;
const shape = (entries: Entry[]) =>
  entries
    .filter((entry) => !entry.leaving)
    .map((entry) => entry.key)
    .toString();
const isElement = (node: unknown): node is HTMLElement => node instanceof HTMLElement;
const keyOf = (element: HTMLElement) => element.dataset.presenceKey ?? '';
/** Cancelling rejects `finished` with an AbortError by design; that is not a failure. */
const stop = (animation: Animation | undefined) => {
  if (!animation) return;
  animation.finished.catch(() => undefined);
  animation.cancel();
};

/**
 * Grid whose keyed children animate in, move to their new cells and fade out (DOM only). Only
 * structural changes are measured. A leaving child floats where it was while the real grid
 * closes its space; focus inside it moves to the first remaining child.
 */
export class PresenceGrid extends Component<PresenceGridProps, State, Snapshot> {
  override state: State = { entries: [] };
  private root = createRef<HTMLDivElement>();
  private animations = new Map<string, Animation>();
  private heightAnimation?: Animation;

  static getDerivedStateFromProps(props: PresenceGridProps, state: State): State {
    const nodes = Children.toArray(props.children).filter(isValidElement);
    const entries = nodes.map((node) => ({ key: String(node.key), node, leaving: false }));
    const keys = new Set(entries.map((entry) => entry.key));
    return {
      entries: [
        ...entries,
        ...state.entries
          .filter((entry) => !keys.has(entry.key))
          .map((entry) => ({ ...entry, leaving: true })),
      ],
    };
  }

  override getSnapshotBeforeUpdate(_props: PresenceGridProps, previous: State): Snapshot {
    const root = this.root.current;
    if (!root || shape(previous.entries) === shape(this.state.entries)) return null;
    const parent = root.getBoundingClientRect();
    const focused = document.activeElement?.closest('[data-presence-key]');
    return {
      height: parent.height,
      focused: isElement(focused) ? keyOf(focused) : undefined,
      positions: new Map(
        Array.from(root.children)
          .filter(isElement)
          .map((element) => {
            const box = element.getBoundingClientRect();
            return [
              keyOf(element),
              {
                left: box.left - parent.left,
                top: box.top - parent.top,
                width: box.width,
                height: box.height,
                opacity: getComputedStyle(element).opacity,
              },
            ];
          }),
      ),
    };
  }

  override componentDidUpdate(_props: PresenceGridProps, _state: State, before: Snapshot) {
    const root = this.root.current;
    if (!root || !before) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const children = Array.from(root.children).filter(isElement);
    if (
      before.focused &&
      this.state.entries.some((entry) => entry.key === before.focused && entry.leaving)
    ) {
      const candidate = children.find((child) => child.dataset.leaving === undefined);
      (candidate?.querySelector<HTMLElement>('button:not(:disabled)') ?? root).focus({
        preventScroll: true,
      });
    }
    stop(this.heightAnimation);
    for (const animation of this.animations.values()) stop(animation);
    this.animations.clear();
    const parent = root.getBoundingClientRect();
    for (const element of children) {
      const key = keyOf(element);
      const entry = this.state.entries.find((candidate) => candidate.key === key);
      if (!entry) continue;
      const old = before.positions.get(key);
      if (entry.leaving) {
        if (old) for (const side of FLOAT) element.style.setProperty(side, `${old[side]}px`);
        if (reduced || !old) {
          this.finish(key);
          continue;
        }
        const animation = element.animate(
          [
            { opacity: old.opacity, transform: 'scale(1)', filter: 'blur(0)' },
            { opacity: 0, transform: 'scale(.94)', filter: 'blur(5px)' },
          ],
          { duration: LEAVE_DURATION, easing: EASING, fill: 'forwards' },
        );
        this.animations.set(key, animation);
        animation.onfinish = () => {
          if (this.animations.get(key) === animation) this.finish(key);
        };
        continue;
      }
      for (const side of FLOAT) element.style.removeProperty(side);
      if (reduced) continue;
      const box = element.getBoundingClientRect();
      const from = old
        ? {
            transform: `translate(${old.left - (box.left - parent.left)}px,${old.top - (box.top - parent.top)}px) scale(${old.width / box.width},${old.height / box.height})`,
            opacity: old.opacity,
          }
        : { transform: 'scale(.97)', opacity: 0 };
      this.animations.set(
        key,
        element.animate([from, { transform: 'none', opacity: 1 }], {
          duration: DURATION,
          easing: EASING,
        }),
      );
    }
    const height = root.getBoundingClientRect().height;
    if (!reduced && Math.abs(height - before.height) > 0.5)
      this.heightAnimation = root.animate(
        [{ height: `${before.height}px` }, { height: `${height}px` }],
        { duration: DURATION, easing: EASING },
      );
  }

  private finish(key: string) {
    stop(this.animations.get(key));
    this.animations.delete(key);
    this.setState((state) => ({
      entries: state.entries.filter((entry) => entry.key !== key || !entry.leaving),
    }));
  }

  override componentWillUnmount() {
    stop(this.heightAnimation);
    for (const animation of this.animations.values()) stop(animation);
  }

  override render() {
    return (
      <Box
        boxRef={this.root}
        tabIndex={-1}
        className={this.props.className}
        dataKind="presence-grid"
        style={composeStyles(
          { layout: { position: 'relative', minWidth: px(0) } },
          this.props.style,
        )}
        surfaceTokens={{ overflowAnchor: 'none', alignContent: 'start' }}
      >
        {this.state.entries.map((entry) => (
          <Box
            key={entry.key}
            dataAttrs={{
              'data-presence-key': entry.key,
              'data-leaving': entry.leaving || undefined,
            }}
            inert={entry.leaving}
            ariaHidden={entry.leaving || undefined}
            style={
              entry.leaving
                ? {
                    layout: { position: 'absolute', minWidth: px(0), zIndex: 1 },
                    pointerEvents: 'none',
                  }
                : { layout: { minWidth: px(0) } }
            }
            surfaceTokens={{ transformOrigin: entry.leaving ? 'center' : 'top left' }}
          >
            {entry.node}
          </Box>
        ))}
      </Box>
    );
  }
}
