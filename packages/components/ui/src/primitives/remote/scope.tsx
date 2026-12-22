/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import {
  nearestRemoteTarget,
  nextRemoteTarget,
  type AdaptiveBounds,
  type RemoteDirection,
  type RemoteTarget,
  type UiStyleSpec,
} from '@kgx/ir';
import { assignRef, type HostKeyEvent } from '@kgx/host';
import { useKgxUi } from '../context.js';
import { Box } from '../elements.js';

const ARROWS: Readonly<Record<string, RemoteDirection>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** Something the focus can be on. */
export interface RemoteStop {
  /** The element, once it is there. */
  node(): unknown;
  /** Has the focus when nothing in the scope had it before. */
  readonly preferred: boolean;
}

interface Focusable {
  focus?(options?: { readonly preventScroll?: boolean }): void;
  requestTVFocus?(): void;
  scrollIntoView?(options: {
    readonly block: 'nearest' | 'center';
    readonly inline: 'nearest' | 'center';
    readonly behavior: 'smooth' | 'auto';
  }): void;
  getBoundingClientRect?(): AdaptiveBounds;
}

const focusable = (node: unknown): Focusable | undefined =>
  typeof node === 'object' && node !== null ? (node as Focusable) : undefined;

function boundsOf(stop: RemoteStop): AdaptiveBounds | undefined {
  const box = focusable(stop.node())?.getBoundingClientRect?.();
  return box && box.width > 0 && box.height > 0 ? box : undefined;
}

/** What a scope knows about its stops. The focus itself belongs to the system. */
export class RemoteFocus {
  private readonly stops = new Set<RemoteStop>();
  private last: { readonly stop: RemoteStop; readonly bounds?: AdaptiveBounds } | undefined;
  private lost = false;
  /** Asked for the focus since it last moved: the first card of a page that has just come. */
  private fresh: RemoteStop | undefined;
  /** Without a gliding page, for those who asked for less motion. */
  calm = false;
  /** Told whenever the focus comes to something in here. */
  entered: (() => void) | undefined;

  add(stop: RemoteStop): () => void {
    this.stops.add(stop);
    if (stop.preferred) this.fresh = stop;
    // Everything was off for a moment, and the focus had nowhere to be.
    if (this.lost) queueMicrotask(() => void (this.lost && this.restore()));
    return () => {
      this.stops.delete(stop);
      if (this.fresh === stop) this.fresh = undefined;
      if (this.last?.stop !== stop || !this.lost) return;
      // The focus went away with its element. After this change is done, the nearest one has it.
      queueMicrotask(() => {
        if (this.lost && this.last?.stop === stop) this.restore();
      });
    };
  }

  /** Called with what has the focus now, and what had it last is remembered. */
  arrived(stop: RemoteStop): void {
    this.lost = false;
    this.fresh = undefined;
    const bounds = boundsOf(stop);
    this.last = { stop, ...(bounds ? { bounds } : {}) };
    this.entered?.();
  }

  /** An element that is taken away while it has the focus says so before it goes. */
  leaving(stop: RemoteStop): void {
    if (this.last?.stop === stop) this.lost = true;
  }

  /** Moves the focus one step. Says whether there was somewhere to go. */
  move(direction: RemoteDirection): boolean {
    const from = this.last && this.stops.has(this.last.stop) ? this.last.stop : undefined;
    const here = from && boundsOf(from);
    if (!here) return this.restore();
    const next = nextRemoteTarget(
      here,
      direction,
      this.targets().filter(({ id }) => id !== from),
    );
    if (!next) return false;
    this.focus(next);
    return true;
  }

  /** Gives the focus back to what had it, or to the nearest to it, or to the first there is. */
  restore(): boolean {
    const { last } = this;
    if (last && this.stops.has(last.stop) && focusable(last.stop.node())) {
      this.focus(last.stop);
      return true;
    }
    const targets = this.targets();
    const stop =
      this.fresh ??
      (last?.bounds && nearestRemoteTarget(last.bounds, targets)) ??
      [...this.stops].find((candidate) => candidate.preferred) ??
      targets[0]?.id ??
      // Nothing is measured before the first frame, and the focus should be there by then.
      this.stops.values().next().value;
    if (stop) this.focus(stop);
    return stop !== undefined;
  }

  private targets(): readonly RemoteTarget<RemoteStop>[] {
    return [...this.stops].flatMap((stop) => {
      const box = boundsOf(stop);
      return box ? [{ id: stop, x: box.x, y: box.y, width: box.width, height: box.height }] : [];
    });
  }

  private focus(stop: RemoteStop): void {
    const node = focusable(stop.node());
    if (!node) return;
    if (node.requestTVFocus) return node.requestTVFocus();
    node.focus?.({ preventScroll: true });
    node.scrollIntoView?.({
      block: 'center',
      inline: 'center',
      behavior: this.calm ? 'auto' : 'smooth',
    });
  }
}

export const RemoteScopeContext = React.createContext<RemoteFocus | null>(null);

export interface RemoteScopeProps {
  readonly id?: string;
  readonly ariaLabel?: string;
  /** The arrows stay inside, as in a dialog. */
  readonly trap?: boolean;
  /** Takes the focus when it appears, and gives it back to the scope around it when it goes. */
  readonly modal?: boolean;
  readonly ariaHidden?: boolean;
  readonly style?: UiStyleSpec;
  readonly scopeRef?: React.Ref<RemoteFocus>;
  readonly onFocusWithin?: () => void;
  /** Nothing lies that way in here. Says whether the focus went somewhere else. */
  readonly onLeave?: (direction: RemoteDirection) => boolean;
  readonly children?: React.ReactNode;
}

/**
 * A part of the screen that a remote walks with its arrows. It remembers where the focus was, so
 * coming back leads there. On a TV the system does the walking, and elsewhere the arrow keys do.
 */
export function RemoteScope({
  id,
  ariaLabel,
  trap = false,
  modal = false,
  ariaHidden,
  style,
  scopeRef,
  onFocusWithin,
  onLeave,
  children,
}: RemoteScopeProps): React.ReactElement {
  const ctx = useKgxUi();
  const outer = React.useContext(RemoteScopeContext);
  const [focus] = React.useState(() => new RemoteFocus());
  focus.calm = ctx.viewport.reducedMotion ?? false;
  focus.entered = onFocusWithin;
  React.useEffect(() => {
    assignRef(scopeRef, focus);
    return () => assignRef(scopeRef, null);
  }, [focus, scopeRef]);
  React.useEffect(() => {
    if (!modal) return undefined;
    focus.restore();
    return () => void outer?.restore();
  }, [focus, modal, outer]);

  const scoped = (
    <RemoteScopeContext.Provider value={focus}>{children}</RemoteScopeContext.Provider>
  );
  const group = ctx.contentHost.renderFocusGroup;
  if (group)
    return group.call(
      ctx.contentHost,
      { id, style, ariaLabel, trap: trap || modal, children: scoped },
      ctx,
    );
  const onKeyDown = (event: HostKeyEvent) => {
    const direction = ARROWS[event.key];
    if (!direction) return;
    if (focus.move(direction) || trap || modal || onLeave?.(direction)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  return (
    <Box
      id={id}
      dataKind="remote-scope"
      role={modal ? 'dialog' : 'group'}
      ariaLabel={ariaLabel}
      ariaModal={modal || undefined}
      ariaHidden={ariaHidden}
      style={style}
      onKeyDown={onKeyDown}
    >
      {scoped}
    </Box>
  );
}
