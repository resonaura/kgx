import { KazumiGXRenderer } from "@kgx/native"
import type { EventPayload } from "@kgx/native"
import {
  App,
  browserRendererAsTest,
  InProcessBackend,
  liveRendererAsTest,
  serveAutomationStdio,
  type LiveAutomationRenderer,
} from "./automation/client.js"
import { createRendererState } from "./renderer-state.js"

export { startFrameLoop, type FrameLoop, type FrameLoopOptions, type FrameRenderer } from "./frames.js"

let automationServed = false

export interface CreateNativeRendererOptions {
  onEvent?: (event: EventPayload) => void
  onError?: (error: unknown) => void
}

export function createNativeRenderer(
  options: CreateNativeRendererOptions = {}
): KazumiGXRenderer {
  let renderer!: KazumiGXRenderer
  renderer = new KazumiGXRenderer((error, event) => {
    if (error) {
      options.onError?.(error)
      return
    }
    try {
      if (createRendererState(renderer).dispatch(event)) options.onEvent?.(event)
    } catch (dispatchError) {
      options.onError?.(dispatchError)
    }
  })
  if (typeof process !== "undefined" && process.stdin && !process.stdin.isTTY && !automationServed) {
    const init = renderer.init.bind(renderer)
    renderer.init = (windowOptions) => {
      init(windowOptions)
      // stdin serves one automation client; the first window gets it.
      if (automationServed) return
      automationServed = true
      enableAutomation(renderer)
    }
  }
  return renderer
}

export function enableAutomation(renderer: LiveAutomationRenderer): void {
  serveAutomationStdio(new InProcessBackend(liveRendererAsTest(renderer)))
}

export function installBrowserAutomation(
  renderer: LiveAutomationRenderer,
  existing?: App
): App {
  if (existing) return existing
  return new App(
    new InProcessBackend(browserRendererAsTest(renderer))
  )
}
