/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import type {
  ActionIntentRequest,
  ActionIntentResult,
  TimelineEntry,
  WidgetConfigValue,
  WidgetProvider,
} from '../sdk/types.js';
import type { WidgetInstance, WidgetRuntimeEntry } from './types.js';

const INTENT_TIMEOUT_MS = 8_000;
const MIN_REFRESH_MS = 1_000;

/**
 * Isolated scheduler & intent executor for `WidgetManager`.
 * Manages per-instance timeline entry timers, occlusion/low-power throttling,
 * and timeout-guarded Action Intents so a slow or failing widget never stalls the shell.
 */
export class WidgetTimelineRunner {
  private readonly timelines = new Map<string, readonly TimelineEntry[]>();
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly now: () => number,
    private readonly getInstance: (instanceId: string) => WidgetInstance | undefined,
    private readonly getProvider: (widgetId: string) => WidgetProvider | undefined,
    private readonly isThrottled: () => boolean,
    private readonly onEntry: (instanceId: string, entry: WidgetRuntimeEntry) => void,
    private readonly onReloadWidget: (widgetId: string) => void,
  ) {}

  clear(instanceId: string): void {
    const timer = this.timers.get(instanceId);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(instanceId);
    }
  }

  forget(instanceId: string): void {
    this.clear(instanceId);
    this.timelines.delete(instanceId);
  }

  clearAllTimers(): void {
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
  }

  private applyTimeline(
    instanceId: string,
    inst: WidgetInstance,
    provider: WidgetProvider,
    now: number,
    timeline: {
      readonly entries: readonly TimelineEntry[];
      readonly policy: 'atEnd' | 'after' | 'never';
      readonly reloadAfter?: number;
    },
  ): void {
    const sorted = [...timeline.entries].sort((a, b) => a.date - b.date);
    this.timelines.set(instanceId, sorted);

    const active = sorted.findLast((entry) => entry.date <= now) ??
      sorted[0] ?? { date: now, data: provider.placeholder(inst.family, inst.config) };

    this.onEntry(instanceId, { data: active.data, updatedAt: now, loading: false });
    this.scheduleNext(instanceId, provider, timeline.policy, timeline.reloadAfter);
  }

  private applyError(
    instanceId: string,
    inst: WidgetInstance,
    provider: WidgetProvider,
    error: unknown,
  ): void {
    this.onEntry(instanceId, {
      data: provider.placeholder(inst.family, inst.config),
      updatedAt: this.now(),
      loading: false,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  refresh(instanceId: string, force = false): Promise<void> | void {
    const inst = this.getInstance(instanceId);
    if (!inst) return;
    const provider = this.getProvider(inst.widgetId);
    if (!provider) return;

    const throttleEnabled = provider.manifest.refreshPolicy.throttleWhenHidden !== false;
    if (!force && throttleEnabled && this.isThrottled()) return;

    const now = this.now();
    try {
      const produced = provider.getTimeline({ family: inst.family, config: inst.config, now });
      if (typeof (produced as PromiseLike<unknown> | null)?.then === 'function') {
        return Promise.resolve(produced).then(
          (timeline) => this.applyTimeline(instanceId, inst, provider, now, timeline),
          (error: unknown) => this.applyError(instanceId, inst, provider, error),
        );
      }
      this.applyTimeline(
        instanceId,
        inst,
        provider,
        now,
        produced as {
          readonly entries: readonly TimelineEntry[];
          readonly policy: 'atEnd' | 'after' | 'never';
          readonly reloadAfter?: number;
        },
      );
    } catch (error) {
      this.applyError(instanceId, inst, provider, error);
    }
  }

  private scheduleNext(
    instanceId: string,
    provider: WidgetProvider,
    policy: 'atEnd' | 'after' | 'never',
    reloadAfter?: number,
  ): void {
    this.clear(instanceId);
    const throttleEnabled = provider.manifest.refreshPolicy.throttleWhenHidden !== false;
    if (throttleEnabled && this.isThrottled()) return;

    const now = this.now();
    const entries = this.timelines.get(instanceId) ?? [];
    const upcoming = entries.find((e) => e.date > now);
    if (upcoming) {
      const delay = Math.max(250, upcoming.date - now);
      this.timers.set(
        instanceId,
        setTimeout(() => {
          const curNow = this.now();
          const list = this.timelines.get(instanceId) ?? [];
          const next = list.findLast((e) => e.date <= curNow);
          if (next)
            this.onEntry(instanceId, { data: next.data, updatedAt: curNow, loading: false });
          this.scheduleNext(instanceId, provider, policy, reloadAfter);
        }, delay),
      );
      return;
    }

    if (policy === 'never') return;
    const minInterval = provider.manifest.refreshPolicy.intervalSeconds * 1000;
    const targetMs =
      policy === 'after' && reloadAfter !== undefined
        ? Math.max(MIN_REFRESH_MS, reloadAfter - now)
        : minInterval > 0
          ? Math.max(MIN_REFRESH_MS, minInterval)
          : 0;
    if (targetMs > 0) {
      this.timers.set(
        instanceId,
        setTimeout(() => void this.refresh(instanceId), targetMs),
      );
    }
  }

  async runIntent(
    instanceId: string,
    intentId: string,
    payload?: Readonly<Record<string, WidgetConfigValue>>,
  ): Promise<ActionIntentResult> {
    const inst = this.getInstance(instanceId);
    if (!inst) return { ok: false, message: 'Widget instance not found.' };
    const provider = this.getProvider(inst.widgetId);
    if (!provider?.performIntent) {
      return { ok: false, message: 'Widget does not implement interactive intents.' };
    }
    const request: ActionIntentRequest = {
      widgetId: inst.widgetId,
      instanceId: inst.instanceId,
      intentId,
      ...(payload ? { payload } : {}),
      config: inst.config,
    };
    try {
      const result = await Promise.race([
        Promise.resolve(provider.performIntent(request)),
        new Promise<ActionIntentResult>((resolve) =>
          setTimeout(
            () => resolve({ ok: false, message: 'Action timed out.', reloadTimeline: false }),
            INTENT_TIMEOUT_MS,
          ),
        ),
      ]);
      if (result.reloadTimeline !== false) this.onReloadWidget(inst.widgetId);
      return result;
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : String(error),
        reloadTimeline: false,
      };
    }
  }
}
