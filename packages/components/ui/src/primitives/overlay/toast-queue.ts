/* SPDX-License-Identifier: Apache-2.0. */
import type * as React from 'react';

export type ToastVariant = 'default' | 'accent' | 'success' | 'warning' | 'danger';
export type ToastPlacement =
  'top' | 'top start' | 'top end' | 'bottom' | 'bottom start' | 'bottom end';

export interface ToastActionProps {
  readonly children: React.ReactNode;
  readonly onPress?: () => void;
}

export interface ToastItemData {
  readonly id: string;
  readonly title?: React.ReactNode;
  readonly description?: React.ReactNode;
  readonly variant: ToastVariant;
  readonly indicator?: React.ReactNode;
  readonly actionProps?: ToastActionProps;
  readonly isLoading?: boolean;
  readonly timeout?: number;
  readonly onClose?: () => void;
}

export interface ToastAddOptions {
  readonly description?: React.ReactNode;
  readonly variant?: ToastVariant;
  readonly indicator?: React.ReactNode;
  readonly actionProps?: ToastActionProps;
  readonly isLoading?: boolean;
  readonly timeout?: number;
  readonly onClose?: () => void;
}

export interface ToastPromiseOptions<T> {
  readonly loading: React.ReactNode;
  readonly success: React.ReactNode | ((data: T) => React.ReactNode);
  readonly error: React.ReactNode | ((err: unknown) => React.ReactNode);
}

/** Reactive, pause-capable toast queue with promise lifecycle helpers. */
export class ToastQueue {
  private items: ToastItemData[] = [];
  private readonly timers = new Map<
    string,
    { timer?: ReturnType<typeof setTimeout>; remaining: number; startedAt: number }
  >();
  private readonly listeners = new Set<() => void>();
  private paused = false;
  private seq = 0;

  constructor(private readonly maxVisible = 5) {}

  getSnapshot = (): readonly ToastItemData[] => this.items;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  add(title: React.ReactNode, options: ToastAddOptions = {}): string {
    const id = `kgx-toast-${++this.seq}`;
    const entry: ToastItemData = {
      id,
      title,
      description: options.description,
      variant: options.variant ?? 'default',
      indicator: options.indicator,
      actionProps: options.actionProps,
      isLoading: options.isLoading,
      timeout: options.timeout ?? (options.isLoading ? 0 : 4500),
      onClose: options.onClose,
    };
    const next = [...this.items, entry];
    if (next.length > this.maxVisible) {
      const evicted = next.shift();
      if (evicted) this.clearTimer(evicted.id);
    }
    this.items = next;
    this.startTimer(id, entry.timeout ?? 0);
    this.emit();
    return id;
  }

  update(id: string, title: React.ReactNode, options: ToastAddOptions = {}): boolean {
    const existing = this.items.find((item) => item.id === id);
    if (!existing) return false;
    const timeout = options.timeout ?? (options.isLoading ? 0 : 4500);
    this.items = this.items.map((item) =>
      item.id === id
        ? {
            ...item,
            title,
            description: options.description ?? item.description,
            variant: options.variant ?? item.variant,
            indicator: options.indicator ?? item.indicator,
            actionProps: options.actionProps ?? item.actionProps,
            isLoading: options.isLoading ?? false,
            timeout,
            onClose: options.onClose ?? item.onClose,
          }
        : item,
    );
    this.startTimer(id, timeout);
    this.emit();
    return true;
  }

  close(id: string): void {
    const target = this.items.find((item) => item.id === id);
    if (!target) return;
    this.clearTimer(id);
    this.items = this.items.filter((item) => item.id !== id);
    target.onClose?.();
    this.emit();
  }

  pauseAll(): void {
    if (this.paused) return;
    this.paused = true;
    const now = Date.now();
    for (const [id, entry] of this.timers) {
      clearTimeout(entry.timer);
      const elapsed = now - entry.startedAt;
      entry.remaining = Math.max(0, entry.remaining - elapsed);
      this.timers.set(id, entry);
    }
  }

  resumeAll(): void {
    if (!this.paused) return;
    this.paused = false;
    for (const [id, entry] of this.timers) {
      if (entry.remaining > 0) this.startTimer(id, entry.remaining);
    }
  }

  clear(): void {
    for (const item of this.items) this.clearTimer(item.id);
    this.items = [];
    this.emit();
  }

  private startTimer(id: string, ms: number): void {
    this.clearTimer(id);
    if (ms <= 0) return;
    const startedAt = Date.now();
    const timer = this.paused ? undefined : setTimeout(() => this.close(id), ms);
    this.timers.set(id, { timer, remaining: ms, startedAt });
  }

  private clearTimer(id: string): void {
    const entry = this.timers.get(id);
    if (entry && entry.timer) clearTimeout(entry.timer);
    this.timers.delete(id);
  }

  private emit(): void {
    for (const listener of this.listeners) listener();
  }
}

export const defaultToastQueue = new ToastQueue();

function toastCall(title: React.ReactNode, options?: ToastAddOptions): string {
  return defaultToastQueue.add(title, options);
}

export const toast = Object.assign(toastCall, {
  success: (title: React.ReactNode, options?: Omit<ToastAddOptions, 'variant'>) =>
    defaultToastQueue.add(title, { ...options, variant: 'success' }),
  danger: (title: React.ReactNode, options?: Omit<ToastAddOptions, 'variant'>) =>
    defaultToastQueue.add(title, { ...options, variant: 'danger' }),
  warning: (title: React.ReactNode, options?: Omit<ToastAddOptions, 'variant'>) =>
    defaultToastQueue.add(title, { ...options, variant: 'warning' }),
  info: (title: React.ReactNode, options?: Omit<ToastAddOptions, 'variant'>) =>
    defaultToastQueue.add(title, { ...options, variant: 'accent' }),
  promise: <T>(promise: Promise<T>, options: ToastPromiseOptions<T>): Promise<T> => {
    const id = defaultToastQueue.add(options.loading, { isLoading: true, timeout: 0 });
    return promise.then(
      (result) => {
        const msg =
          typeof options.success === 'function' ? options.success(result) : options.success;
        defaultToastQueue.update(id, msg, { variant: 'success', isLoading: false });
        return result;
      },
      (err) => {
        const msg = typeof options.error === 'function' ? options.error(err) : options.error;
        defaultToastQueue.update(id, msg, { variant: 'danger', isLoading: false });
        throw err;
      },
    );
  },
  close: (id: string) => defaultToastQueue.close(id),
  clear: () => defaultToastQueue.clear(),
});
