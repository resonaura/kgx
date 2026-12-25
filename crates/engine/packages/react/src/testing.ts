import type { ReactNode } from "react"
import type { EventPayload } from "@kgx/native"
import { TestRenderer, hasNativeTestRenderer, type TestWindowOptions } from "@kgx/native/testing"
import { createRoot, flushSync, type Root } from "./reconciler/reconciler.js"
import { handleKazumiGXEvent } from "./reconciler/event-registry.js"

/** What a screenshot of a test shows, pixel by pixel. */
export { decodePixels, type Pixels } from "./testing/pixels.js"

export * from "@kgx/native/testing"

export interface TestRoot {
  root: Root
  renderer: TestRenderer
  render: (node: ReactNode) => void
  unmount: () => void
}

// Weak ownership permits native finalization when callers drop a root without explicit cleanup.
const ownedRoots = new WeakMap<TestRenderer, () => void>()
const liveRenderers = new Set<WeakRef<TestRenderer>>()
const finalizer = new FinalizationRegistry<WeakRef<TestRenderer>>((reference) => {
  liveRenderers.delete(reference)
})

/** Deterministic fixture cleanup; does not keep otherwise unreachable renderers alive. */
export function cleanupTestRoots(): void {
  const errors: unknown[] = []
  for (const reference of liveRenderers) {
    liveRenderers.delete(reference)
    const renderer = reference.deref()
    if (!renderer) continue
    try {
      ownedRoots.get(renderer)?.()
    } catch (error) {
      errors.push(error)
    }
  }
  if (errors.length) throw new AggregateError(errors, "Test root cleanup failed")
}

export function createTestRoot(options: TestWindowOptions = {}): TestRoot {
  let renderer!: TestRenderer
  renderer = new TestRenderer({
    ...options,
    dispatchEvent: (event: EventPayload) => {
      flushSync(() => handleKazumiGXEvent(event, renderer))
    },
  })
  let root: Root
  try {
    root = createRoot(renderer, {
      onKeyDown: options.onKeyDown,
      onKeyUp: options.onKeyUp,
      onSelectionChange: options.onSelectionChange,
      tabNavigation: options.tabNavigation,
      keyboardFocusDim: options.keyboardFocusDim,
    })
  } catch (error) {
    renderer.dispose()
    throw error
  }
  const render = (node: ReactNode): void => {
    flushSync(() => root.render(node))
    renderer.flush()
  }
  let disposed = false
  const reference = new WeakRef(renderer)
  const unmount = (): void => {
    if (disposed) return
    disposed = true
    ownedRoots.delete(renderer)
    liveRenderers.delete(reference)
    finalizer.unregister(reference)
    try {
      root.unmount()
    } finally {
      renderer.dispose()
    }
  }
  ownedRoots.set(renderer, unmount)
  liveRenderers.add(reference)
  finalizer.register(renderer, reference, reference)
  return { root, renderer, render, unmount }
}

export { TestRenderer, hasNativeTestRenderer }
