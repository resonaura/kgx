/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import * as React from 'react';
import { osLog } from '../../core/log/bus.js';

const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

/** A part that failed comes back after this, in case that its trouble was of the moment. */
const BACK_MS = 3000;
/** One that fails this often stays away until the shell begins anew. */
const TRIES = 3;

interface PartProps {
  /** For the messages of the system. */
  readonly name: string;
  readonly children: React.ReactNode;
}

/** A part of the shell that can do without: when it fails, it goes away alone. */
export class Part extends React.Component<PartProps, { readonly failed: boolean }> {
  override state = { failed: false };
  private falls = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  static getDerivedStateFromError(): { readonly failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    osLog.fell(asError(error), this.props.name);
    this.falls += 1;
    if (this.falls >= TRIES) return;
    this.timer = setTimeout(() => this.setState({ failed: false }), BACK_MS);
  }

  override componentWillUnmount(): void {
    clearTimeout(this.timer);
  }

  override render(): React.ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export interface Fall {
  /** Undefined where the process itself fell, and this is the next one. */
  readonly error?: Error;
  readonly goOn: () => void;
}

interface WholeProps {
  readonly children: React.ReactNode;
  /** What the person sees in place of the shell. */
  readonly screen: (fall: Fall) => React.ReactNode;
  /** The shell before this one fell with its whole process. */
  readonly fell?: boolean;
}

interface WholeState {
  readonly shown: boolean;
  readonly error?: Error | undefined;
}

/** The last guard: the screen is never left empty. */
export class Whole extends React.Component<WholeProps, WholeState> {
  override state: WholeState = { shown: this.props.fell === true };

  static getDerivedStateFromError(error: unknown): WholeState {
    return { shown: true, error: asError(error) };
  }

  override componentDidCatch(error: unknown): void {
    osLog.fell(asError(error), 'Shell');
  }

  private readonly goOn = (): void => this.setState({ shown: false, error: undefined });

  override render(): React.ReactNode {
    const { shown, error } = this.state;
    if (!shown) return this.props.children;
    return this.props.screen({ ...(error ? { error } : {}), goOn: this.goOn });
  }
}
