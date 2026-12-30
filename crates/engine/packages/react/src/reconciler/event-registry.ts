import type { EventPayload } from "@kgx/native"
import {
  createRendererState,
  registerEventHandler,
  unregisterEventHandler,
  unregisterEventHandlers,
} from "@kgx/native/host"
import type {
  Container,
  ElementIdAllocator,
  EventHandlerMap,
  NativeRenderer,
} from "../types/host.js"

/** The mounted elements of a renderer, for `readElements`. */
const mounted = new WeakMap<NativeRenderer, Container["instances"]>()
const bindings = new WeakMap<Container, { detach(): boolean }>()

export const mountedElements = (renderer: NativeRenderer): Container["instances"] | undefined =>
  mounted.get(renderer)

export function idAllocatorFor(renderer: NativeRenderer): ElementIdAllocator {
  return createRendererState(renderer).ids
}

export function attachRoot(renderer: NativeRenderer, container: Container): void {
  const binding = createRendererState(renderer).attach({
    eventHandlers: container.eventHandlers,
    onWindowKeyDown: container.windowKeyEventHandlers.onKeyDown,
    onWindowKeyUp: container.windowKeyEventHandlers.onKeyUp,
    onSelectionChange: container.windowKeyEventHandlers.onSelectionChange,
    tabNavigation: container.windowKeyEventHandlers.tabNavigation,
    onEvent: container.onEvent,
  })
  container.windowKeyEventId = binding.windowKeyEventId
  container.windowSelectionEventId = binding.windowSelectionEventId
  bindings.set(container, binding)
  mounted.set(renderer, container.instances)
}

export function detachRoot(renderer: NativeRenderer, container: Container): boolean {
  const binding = bindings.get(container)
  if (!binding) return false
  bindings.delete(container)
  if (mounted.get(renderer) === container.instances) mounted.delete(renderer)
  return binding.detach()
}

export function handleKazumiGXEvent(
  payload: EventPayload,
  renderer: NativeRenderer
): boolean {
  return createRendererState(renderer).dispatch(payload)
}

export {
  registerEventHandler,
  unregisterEventHandler,
  unregisterEventHandlers,
}

export type { EventHandlerMap }
