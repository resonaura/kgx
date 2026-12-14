/* SPDX-License-Identifier: Apache-2.0. */
import { beforeEach, describe, expect, it, vi } from "vitest"
import type { FrameLoopOptions } from "@kgx/native/runtime"

const fixture = vi.hoisted(() => ({
  open: true,
  options: undefined as FrameLoopOptions | undefined,
  init: vi.fn(),
  registerFont: vi.fn(),
  close: vi.fn(),
  render: vi.fn(),
  unmount: vi.fn(),
  stop: vi.fn(),
  error: vi.fn(),
}))
vi.mock("@kgx/native/runtime", () => ({
  createNativeRenderer: () => ({
    init: fixture.init,
    registerFont: fixture.registerFont,
    isWindowOpen: () => fixture.open,
    closeWindow: fixture.close,
  }),
  startFrameLoop: (_renderer: unknown, options: FrameLoopOptions) => {
    fixture.options = options
    return { stop: fixture.stop }
  },
}))
vi.mock("../../reconciler/reconciler.js", () => ({
  createRoot: () => ({ render: fixture.render, unmount: fixture.unmount }),
  flushSync: (run: () => void) => run(),
}))
vi.mock("@kgx/log", () => ({ createLogger: () => ({ error: fixture.error }) }))

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  fixture.open = true
  fixture.options = undefined
  fixture.registerFont.mockReset()
  fixture.close.mockImplementation(() => {
    fixture.open = false
    return true
  })
})

describe("window ownership", () => {
  it("closes a newly opened native window when font registration fails", async () => {
    const { openWindow, openWindows } = await import("../../reconciler/windows.js")
    const error = new Error("invalid font")
    fixture.registerFont.mockImplementation(() => {
      throw error
    })
    expect(() => openWindow(null, { fonts: [new Uint8Array([0])] })).toThrow(error)
    expect(fixture.close).toHaveBeenCalledTimes(1)
    expect(openWindows()).toEqual([])
    expect(fixture.options).toBeUndefined()
  })

  it("waits for native closure before releasing the frame loop and resolves once", async () => {
    const { openWindow, openWindows } = await import("../../reconciler/windows.js")
    const handle = openWindow(null)
    const listener = vi.fn()
    handle.onClose(listener)
    handle.close()
    handle.close()
    expect(fixture.close).toHaveBeenCalledTimes(1)
    expect(fixture.stop).not.toHaveBeenCalled()
    expect(() => handle.render(null)).toThrow("closed")
    fixture.options?.onClosed?.()
    fixture.options?.onClosed?.()
    await handle.closed
    expect(handle.open).toBe(false)
    expect(openWindows()).toEqual([])
    expect(listener).toHaveBeenCalledTimes(1)
    expect(fixture.unmount).toHaveBeenCalledTimes(1)
    expect(fixture.stop).toHaveBeenCalledTimes(1)
  })

  it("notifies every close listener and resolves closed when a listener throws", async () => {
    const { openWindow } = await import("../../reconciler/windows.js")
    const handle = openWindow(null)
    const error = new Error("listener failed")
    const next = vi.fn()
    handle.onClose(() => {
      throw error
    })
    handle.onClose(next)
    fixture.open = false
    fixture.options?.onClosed?.()
    await handle.closed
    expect(next).toHaveBeenCalledTimes(1)
    expect(fixture.error).toHaveBeenCalledWith("window close listener error", error)
    const late = vi.fn()
    handle.onClose(late)
    expect(late).toHaveBeenCalledTimes(1)
  })
})
