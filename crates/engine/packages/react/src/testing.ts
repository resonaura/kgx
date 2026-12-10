import type { ReactNode } from "react"
import type { EventPayload } from "@kazumigx/native"
import {
  TestRenderer,
  hasNativeTestRenderer,
  type TestWindowOptions,
} from "@kazumigx/native/testing"
import { createRoot, flushSync, type Root } from "./reconciler/reconciler.js"
import { handleKazumiGXEvent } from "./reconciler/event-registry.js"

export * from "@kazumigx/native/testing"

export interface TestRoot {
  root: Root
  renderer: TestRenderer
  render: (node: ReactNode) => void
  unmount: () => void
}

export function createTestRoot(options: TestWindowOptions = {}): TestRoot {
  let renderer!: TestRenderer
  renderer = new TestRenderer({
    ...options,
    dispatchEvent: (event: EventPayload) => {
      flushSync(() => handleKazumiGXEvent(event, renderer))
    },
  })
  const root = createRoot(renderer, {
    onKeyDown: options.onKeyDown,
    onKeyUp: options.onKeyUp,
    onSelectionChange: options.onSelectionChange,
    tabNavigation: options.tabNavigation,
    keyboardFocusDim: options.keyboardFocusDim,
  })
  const render = (node: ReactNode): void => {
    flushSync(() => root.render(node))
    renderer.flush()
  }
  return { root, renderer, render, unmount: root.unmount }
}

export { TestRenderer, hasNativeTestRenderer }
