/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type { DesktopGesture } from '@kgx/spaces';
import type { LaunchpadSwipeHandler } from '@kgx/shell';
import { createSpring } from '@kgx/ui';
import type { DesktopShell, View } from '../core/shell.js';
import type { Slides } from '../view/slides.js';

type Panel = Exclude<View, 'desk'>;
type Route = Panel | 'spaces' | 'launchpad-pages' | 'launchpad-exit';
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const sign = (view: Panel) => (view === 'app-windows' ? 1 : -1);

/** One continuous contact owns an axis until the fingers leave. Only the endpoints change
 * shell state. The intermediate frames go straight to the registered compositor layers. */
export class Travel {
  private start: View = 'desk';
  private route: Route | null = null;
  private contact = false;
  private screen = '';
  private x = 0;
  private y = 0;
  private origin = 0;
  private velocity = 0;
  private time = 0;
  private readonly spring;
  private readonly layers = new Set<() => void>();
  private readonly listeners = new Set<() => void>();
  private slides?: Slides;
  private launchpadSwipe?: LaunchpadSwipeHandler;
  private wheelTimer?: ReturnType<typeof setTimeout>;
  private scale = 1;
  private tracking = false;

  constructor(private readonly shell: DesktopShell) {
    this.spring = createSpring(
      0,
      310,
      35,
      (value) => {
        for (const paint of this.layers) paint();
        if (!this.contact && this.route && value === this.spring.target) this.complete();
      },
      () => !!this.slides?.still,
    );
  }

  readonly watch = (fn: () => void) => {
    this.layers.add(fn);
    return () => {
      this.layers.delete(fn);
    };
  };

  readonly subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  };

  readonly panel = (): Panel | null =>
    this.route === 'spaces' || this.route === 'launchpad-pages' || this.route === 'launchpad-exit'
      ? null
      : this.route;

  readonly bindLaunchpad = (handler: LaunchpadSwipeHandler): (() => void) => {
    this.launchpadSwipe = handler;
    return () => {
      if (this.launchpadSwipe === handler) this.launchpadSwipe = undefined;
    };
  };

  get progress(): number {
    return clamp(this.spring.value);
  }

  bind(slides: Slides): () => void {
    this.slides = slides;
    const stop = this.shell.ports.windows.gestures?.(this.receive);
    const leave = this.shell.subscribe(() => {
      const panel = this.panel();
      if (panel && this.shell.state().view !== panel) this.reset();
    });
    return () => {
      stop?.();
      leave();
      this.reset();
      this.slides = undefined;
    };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private reset(): void {
    clearTimeout(this.wheelTimer);
    this.wheelTimer = undefined;
    this.spring.stop();
    this.contact = false;
    this.route = null;
    this.notify();
  }

  private complete(): void {
    const close = this.spring.target === 0 && this.shell.state().view === this.panel();
    this.route = null;
    if (close) this.shell.set({ view: 'desk' });
    this.notify();
  }

  /** Browsers expose trackpad pinches as zoom wheels and omit the release event. */
  zoom(delta: number): boolean {
    if (this.wheelTimer === undefined) {
      if (this.contact) return false;
      this.receive({ type: 'begin' });
      this.scale = 1;
    }
    if (!this.contact) return false;
    this.scale *= Math.exp(-delta / 160);
    this.receive({ type: 'pinch', scale: this.scale });
    clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => {
      this.wheelTimer = undefined;
      this.receive({ type: 'end' });
    }, 140);
    return true;
  }

  readonly receive = (event: DesktopGesture): void => {
    const state = this.shell.state();
    if (event.type === 'begin') {
      if (
        state.held ||
        state.switching ||
        state.asking ||
        state.search ||
        state.widgetGallery ||
        state.emojiPicker
      )
        return;
      if (this.contact) this.receive({ type: 'cancel' });
      this.spring.stop();
      this.contact = true;
      this.start = state.view;
      this.screen = state.desktop.screen;
      this.origin = this.panel() ? this.progress : this.start === 'desk' ? 0 : 1;
      this.x = this.y = this.velocity = 0;
      this.time = performance.now();
      this.tracking = false;
      return;
    }
    if (!this.contact) return;
    if (event.type === 'end' || event.type === 'cancel') {
      this.contact = false;
      const cancel = event.type === 'cancel';
      if (this.route === 'spaces') {
        this.slides?.finish(this.screen, cancel);
        this.route = null;
        return;
      }
      if (this.route === 'launchpad-pages') {
        this.launchpadSwipe?.finish(cancel);
        this.route = null;
        return;
      }
      if (this.route === 'launchpad-exit') {
        this.route = null;
        if (!cancel) {
          if (this.y < -40) this.shell.command('overview');
          else if (this.y > 40) this.shell.set({ view: 'desk' });
        }
        return;
      }
      if (!this.route) return;
      const speed = cancel || performance.now() - this.time > 85 ? 0 : this.velocity;
      const target = cancel
        ? Number(this.start !== 'desk')
        : Number(this.progress + speed * 0.09 >= 0.5);
      if (this.spring.value === target) this.complete();
      else this.spring.set(target, false, speed);
      return;
    }
    let delta = 0;
    if (event.type === 'swipe') {
      if (this.route === 'launchpad') return;
      this.x += event.x;
      this.y += event.y;
      if (this.start === 'launchpad') {
        if (!this.route) {
          if (Math.max(Math.abs(this.x), Math.abs(this.y)) < 5) return;
          this.route = Math.abs(this.x) >= Math.abs(this.y) ? 'launchpad-pages' : 'launchpad-exit';
        }
        if (this.route === 'launchpad-pages') {
          this.launchpadSwipe?.pan(this.x);
          this.x = 0;
        }
        return;
      }
      if (!this.route) {
        if (Math.max(Math.abs(this.x), Math.abs(this.y)) < 5) return;
        if (Math.abs(this.x) > Math.abs(this.y)) {
          if (this.start !== 'desk') return;
          this.route = 'spaces';
        } else
          this.route = this.start !== 'desk' ? this.start : this.y < 0 ? 'overview' : 'app-windows';
      }
      if (this.route === 'spaces') {
        this.slides?.pan(this.screen, -this.x);
        this.x = 0;
        return;
      }
      if (this.route === 'launchpad-pages' || this.route === 'launchpad-exit') return;
      delta = (sign(this.route) * this.y) / 235;
    } else if (event.type === 'pinch') {
      if (
        (this.start !== 'desk' && this.start !== 'launchpad') ||
        (this.route && this.route !== 'launchpad')
      )
        return;
      if (!this.route && Math.abs(event.scale - 1) < 0.025) return;
      if (!this.route && this.start === 'desk' && event.scale > 1) return;
      this.route = 'launchpad';
      delta = (1 - event.scale) / 0.44;
    } else return;
    const previous = this.tracking ? this.progress : this.origin;
    const now = performance.now();
    const next = clamp(this.origin + delta);
    const speed = ((next - previous) * 1000) / Math.max(12, now - this.time);
    this.velocity = Math.max(-3, Math.min(3, 0.35 * this.velocity + 0.65 * speed));
    this.time = now;
    this.spring.set(next, true);
    if (!this.tracking) {
      this.tracking = true;
      if (this.start === 'desk') this.shell.command(this.route);
      this.notify();
    }
  };
}

const owners = new WeakMap<DesktopShell, Travel>();
export function travelOf(shell: DesktopShell): Travel {
  const known = owners.get(shell);
  if (known) return known;
  const travel = new Travel(shell);
  owners.set(shell, travel);
  return travel;
}
