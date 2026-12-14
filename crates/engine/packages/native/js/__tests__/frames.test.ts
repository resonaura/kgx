/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

// Scheduling tests use synthetic renderers; the real-window probe proves AppKit behavior.
// Import a fresh scheduler per test so a kept-alive application cannot leak into another.
let start: typeof import("../frames.js").startFrameLoop
beforeEach(async () => {
  vi.useFakeTimers()
  vi.resetModules()
  start = (await import("../frames.js")).startFrameLoop
})
afterEach(() => {
  vi.clearAllTimers()
  vi.useRealTimers()
})

function renderer() {
  let open = true
  let running = true
  return {
    requiresTick: () => true,
    tick: vi.fn(() => running),
    isWindowOpen: () => open,
    close: () => {
      open = false
    },
    quit: () => {
      running = false
    },
  }
}

describe("shared frame scheduling", () => {
  it("keeps the timer stopped when stop is called from a tick", () => {
    let stop: (() => void) | undefined
    const loop = start(
      {
        requiresTick: () => true,
        tick: () => {
          stop?.()
          return true
        },
      },
      { frameMs: 10 },
    )
    stop = loop.stop
    vi.advanceTimersByTime(10)
    expect(vi.getTimerCount()).toBe(0)
  })

  it("preserves hosts whose tick returns no value", () => {
    const tick = vi.fn(() => undefined)
    const terminated = vi.fn()
    const loop = start(
      { requiresTick: () => true, tick },
      { frameMs: 10, onTerminated: terminated },
    )
    vi.advanceTimersByTime(30)
    expect(tick).toHaveBeenCalledTimes(4)
    expect(terminated).not.toHaveBeenCalled()
    loop.stop()
  })

  it.skipIf(process.platform !== "darwin")(
    "pumps one application for several windows and reports each closure once",
    () => {
      const one = renderer()
      const two = renderer()
      const closed = [vi.fn(), vi.fn()]
      const ended = [vi.fn(), vi.fn()]
      start(one, { frameMs: 10, onClosed: closed[0], onTerminated: ended[0] })
      start(two, { frameMs: 10, onClosed: closed[1], onTerminated: ended[1] })
      vi.advanceTimersByTime(20)
      expect(one.tick).toHaveBeenCalledTimes(3)
      expect(two.tick).not.toHaveBeenCalled()
      one.close()
      vi.advanceTimersByTime(10)
      expect(closed[0]).toHaveBeenCalledTimes(1)
      expect(closed[1]).not.toHaveBeenCalled()
      vi.advanceTimersByTime(10)
      expect(two.tick).toHaveBeenCalledTimes(1)
      two.close()
      vi.advanceTimersByTime(10)
      expect(closed[1]).toHaveBeenCalledTimes(1)
      expect(ended[0]).not.toHaveBeenCalled()
      // Continue pumping after the last window, e.g. an app with a tray icon.
      const ticks = two.tick.mock.calls.length
      vi.advanceTimersByTime(20)
      expect(two.tick.mock.calls.length).toBeGreaterThan(ticks)
      two.quit()
      vi.advanceTimersByTime(10)
      for (const callback of ended) expect(callback).toHaveBeenCalledTimes(1)
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it("reports a throwing close callback and still notifies termination", () => {
    const host = renderer()
    const error = new Error("close listener failed")
    const onError = vi.fn()
    const ended = vi.fn()
    start(host, {
      frameMs: 10,
      onClosed: () => {
        throw error
      },
      onTerminated: ended,
      onError,
    })
    host.quit()
    vi.advanceTimersByTime(10)
    expect(onError).toHaveBeenCalledExactlyOnceWith(error)
    expect(ended).toHaveBeenCalledTimes(1)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.skipIf(process.platform !== "darwin")("allows a new window from a close listener", () => {
    const one = renderer()
    const two = renderer()
    const firstClosed = vi.fn(() => start(two, { frameMs: 10 }))
    start(one, { frameMs: 10, onClosed: firstClosed })
    one.close()
    vi.advanceTimersByTime(20)
    expect(firstClosed).toHaveBeenCalledTimes(1)
    expect(two.tick).toHaveBeenCalledTimes(1)
    two.quit()
    vi.advanceTimersByTime(10)
    expect(vi.getTimerCount()).toBe(0)
  })
  it.skipIf(process.platform !== "darwin")(
    "keeps a replacement opened by the final close listener running",
    () => {
      const one = renderer()
      const two = renderer()
      start(one, {
        frameMs: 10,
        onClosed: () => {
          start(two, { frameMs: 10 })
        },
      })
      one.quit()
      vi.advanceTimersByTime(20)
      expect(two.tick).toHaveBeenCalledTimes(1)
      two.quit()
      vi.advanceTimersByTime(10)
      expect(vi.getTimerCount()).toBe(0)
    },
  )
})
