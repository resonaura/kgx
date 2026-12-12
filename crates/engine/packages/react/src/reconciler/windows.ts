// Any number of windows from the main process (K9.10a): each window is its own renderer and
// React root, and they all ride the process's one frame pump. Every window lives in the same
// JavaScript context, so stores and module state are shared between them.
import type { ReactNode } from "react"
import { createLogger } from "@kgx/log"
import type { WindowOptions } from "@kgx/native"
import { createNativeRenderer, startFrameLoop, type FrameLoop } from "@kgx/native/runtime"
import { createRoot, flushSync, type Root } from "./reconciler.js"
import type { NativeRenderer, RootEventHandlers } from "../types/host.js"

const log = createLogger("kgx")

type WindowHandlers = Pick<
  RootEventHandlers,
  "onKeyDown" | "onKeyUp" | "onSelectionChange" | "tabNavigation" | "keyboardFocusDim"
>

export interface OpenWindowOptions extends WindowOptions, WindowHandlers {
  /** TrueType/OpenType fonts this window draws with, registered before the first render. */
  fonts?: readonly (Uint8Array | ArrayBuffer)[]
}

/** A window opened with `openWindow`. */
export interface KgxWindow {
  /** The engine renderer, for calls the handle does not wrap. */
  readonly renderer: NativeRenderer
  /** False once the window closed, by the user or by `close()`. */
  readonly open: boolean
  /** Settles when the window has closed and its tree unmounted. */
  readonly closed: Promise<void>
  /** Replaces what the window shows. */
  render(node: ReactNode): void
  setTitle(title: string): void
  /** Brings the window forward and gives it focus. */
  focus(): void
  minimize(): void
  /** Closes the window; other windows stay open. Does nothing when it already closed. */
  close(): void
  /** Calls `listener` once when the window closes; returns unsubscribe. */
  onClose(listener: () => void): () => void
}

interface WindowRenderer extends NativeRenderer {
  init(options?: WindowOptions | null): void
  closeWindow?(): boolean
  isWindowOpen?(): boolean
  setWindowTitle?(title: string): void
  activateWindow?(): void
  minimizeWindow?(): void
  registerFont?(data: Buffer): void
  requiresTick(): boolean
  tick(): boolean
}

const open = new Set<KgxWindow>()

/** Every window `openWindow` opened that is still open, oldest first. */
export function openWindows(): readonly KgxWindow[] {
  return [...open]
}

function toFontBuffer(data: Uint8Array | ArrayBuffer): Buffer {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

/**
 * Open a native window showing `node`, beside any windows already open. The process keeps
 * running while a window is open, and quits with the last one unless the app keeps running.
 *
 * ```tsx
 * const settings = openWindow(<Settings />, { title: "Settings", width: 480, height: 360 })
 * settings.closed.then(() => console.log("settings closed"))
 * ```
 */
export function openWindow(node: ReactNode, options: OpenWindowOptions = {}): KgxWindow {
  const {
    fonts,
    onKeyDown,
    onKeyUp,
    onSelectionChange,
    tabNavigation,
    keyboardFocusDim,
    ...windowOptions
  } = options
  let root: Root | undefined
  const renderer: WindowRenderer = createNativeRenderer({
    onError: (error) => log.error("window error", error),
  })
  renderer.init(windowOptions)
  for (const font of fonts ?? []) renderer.registerFont?.(toFontBuffer(font))
  root = createRoot(renderer, {
    onKeyDown,
    onKeyUp,
    onSelectionChange,
    tabNavigation,
    keyboardFocusDim,
    onUncaughtError: (error) => log.error("window render error", error),
  })
  const listeners = new Set<() => void>()
  let resolveClosed!: () => void
  const closed = new Promise<void>((resolve) => {
    resolveClosed = resolve
  })
  let isOpen = true
  let loop: FrameLoop | undefined
  const finish = () => {
    if (!isOpen) return
    isOpen = false
    open.delete(handle)
    loop?.stop()
    root?.unmount()
    root = undefined
    for (const listener of [...listeners]) listener()
    listeners.clear()
    resolveClosed()
  }
  const handle: KgxWindow = {
    renderer,
    get open() {
      return isOpen
    },
    closed,
    render(next) {
      if (!root) throw new Error("This window has closed")
      flushSync(() => root?.render(next))
    },
    setTitle: (title) => renderer.setWindowTitle?.(title),
    focus: () => renderer.activateWindow?.(),
    minimize: () => renderer.minimizeWindow?.(),
    close() {
      if (!isOpen) return
      renderer.closeWindow?.()
      finish()
    },
    onClose(listener) {
      if (!isOpen) {
        listener()
        return () => undefined
      }
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
  loop = startFrameLoop(renderer, {
    onClosed: finish,
    onError: (error) => log.error("window frame error", error),
  })
  open.add(handle)
  handle.render(node)
  return handle
}
