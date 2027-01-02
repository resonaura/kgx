/* SPDX-License-Identifier: Apache-2.0. */
// One frame pump for every KGX window in the process (K9.10a).
//
// On macOS every window belongs to one application: one `tick()` pumps AppKit for all of
// them, and the display-link wake hook is shared by the process. On Windows and Linux each
// renderer runs its own application on its own UI thread, so the pump ticks each one.

import { createLogger } from "@kgx/log"

const log = createLogger("kgx")
const DEFAULT_FRAME_MS = 4
// On Linux/Windows the native UI runs on its own thread and JS `tick()` only checks whether
// that thread exited; polling at 20 Hz avoids 250 Hz idle wakeups across every process.
const DEFAULT_THREADED_POLL_MS = 50
// On macOS embedded hosts, AppKit input events (mouse move, hover, scroll, click) are only
// drained when `tick()` runs `nextEventMatchingMask`. Keeping fallback polling at 8 ms avoids
// 100 ms input stalls after CVDisplayLink stops while keeping idle CPU negligible.
const FRAME_WAKE_FALLBACK_MS = 8

export interface FrameLoop {
  stop(): void
}

export interface FrameRenderer {
  requiresTick(): boolean
  /** False once the application quit (macOS) or this window's UI thread ended. */
  tick(): boolean | void
  setFrameWakeCallback?(callback: (() => void) | null): boolean
  /** False once this renderer's window closed; renderers without it close with the app. */
  isWindowOpen?(): boolean
}

export interface FrameLoopOptions {
  /** Timer polling at this interval instead of the macOS display-link wake. */
  frameMs?: number
  /** This renderer's window closed, by the user or on request. */
  onClosed?: () => void
  /**
   * The application ended: on macOS when it quit, which it does with its last window unless
   * it keeps running; elsewhere when no KGX window is left open.
   */
  onTerminated?: () => void
  onError?: (error: unknown) => void
}

interface Entry {
  readonly renderer: FrameRenderer
  readonly options: FrameLoopOptions
}

const sharedApp = typeof process !== "undefined" && process.platform === "darwin"
const live = new Set<Entry>()
/** Windows that closed while the application ran on; told when it ends. */
const waiting: Entry[] = []
/** macOS: the entry whose renderer pumps the application once its windows have closed. */
let keeper: Entry | undefined
let timer: ReturnType<typeof setTimeout> | undefined
let wakeOwner: FrameRenderer | undefined
let frameMs = DEFAULT_FRAME_MS
/** A window opened from a callback during a pump joins the next one. */
let pumping = false

function report(entry: Entry, error: unknown): void {
  if (entry.options.onError) entry.options.onError(error)
  else log.error("frame loop error", error)
}

function notify(entry: Entry, callback: (() => void) | undefined): void {
  try {
    callback?.()
  } catch (error) {
    report(entry, error)
  }
}

function finish(entry: Entry): void {
  if (!live.delete(entry)) return
  if (entry.options.onTerminated) waiting.push(entry)
  notify(entry, entry.options.onClosed)
}

function halt(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  wakeOwner?.setFrameWakeCallback?.(null)
  wakeOwner = undefined
  keeper = undefined
}

function terminate(): void {
  halt()
  for (const entry of waiting.splice(0)) notify(entry, entry.options.onTerminated)
}

function tick(entry: Entry): boolean {
  try {
    return entry.renderer.tick() !== false
  } catch (error) {
    report(entry, error)
    return true
  }
}

/** Returns false once the application ended. */
function pumpShared(): boolean {
  const driver = live.values().next().value ?? keeper
  if (!driver) return false
  keeper = driver
  if (!tick(driver)) {
    for (const entry of [...live]) finish(entry)
    // A close listener may have opened a replacement window in the same host.
    return live.size > 0
  }
  for (const entry of [...live]) if (entry.renderer.isWindowOpen?.() === false) finish(entry)
  // With every window closed the application quits, unless it keeps running: tick on.
  return true
}

function pumpEach(): boolean {
  for (const entry of [...live]) {
    if (!tick(entry) || entry.renderer.isWindowOpen?.() === false) finish(entry)
  }
  return live.size > 0
}

function pump(): void {
  if (timer !== undefined) clearTimeout(timer)
  timer = undefined
  const started = performance.now()
  pumping = true
  let running: boolean
  try {
    running = sharedApp ? pumpShared() : pumpEach()
  } finally {
    pumping = false
  }
  if (!running) {
    terminate()
    return
  }
  // A callback may have stopped the last loop while tick() was on the stack.
  if (live.size === 0 && !keeper) {
    halt()
    return
  }
  const elapsed = performance.now() - started
  const delay = wakeOwner
    ? elapsed >= 6
      ? frameMs
      : FRAME_WAKE_FALLBACK_MS
    : Math.max(0, frameMs - elapsed)
  timer = setTimeout(pump, delay)
}

/**
 * Drive `renderer`'s window. Any number of windows share one pump: each loop's `onClosed`
 * runs when its window closes, and `onTerminated` when the application ends.
 */
export function startFrameLoop(renderer: FrameRenderer, options: FrameLoopOptions = {}): FrameLoop {
  if (!renderer.requiresTick()) return { stop() {} }
  const entry: Entry = { renderer, options }
  const starting = timer === undefined && !pumping
  live.add(entry)
  if (starting) {
    frameMs = options.frameMs ?? (sharedApp ? DEFAULT_FRAME_MS : DEFAULT_THREADED_POLL_MS)
    if (options.frameMs === undefined && renderer.setFrameWakeCallback?.(pump) === true) {
      wakeOwner = renderer
    }
    pump()
  }
  return {
    stop() {
      if (!live.delete(entry)) return
      // Stopping the last loop stops the pump; windows that closed earlier keep waiting.
      if (live.size === 0) halt()
    },
  }
}
