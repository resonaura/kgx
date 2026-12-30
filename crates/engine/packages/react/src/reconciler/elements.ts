/* SPDX-License-Identifier: Apache-2.0. */
import { createRendererState } from "@kgx/native/host"
import type { ElementBounds, NativeRenderer, Props } from "../types/host.js"
import { mountedElements } from "./event-registry.js"

/** An element as a screen reader needs it: what it says of itself, and where it was painted last. */
export interface MountedElement {
  readonly id: number
  readonly type: string
  /** Empty for text that stands by itself. */
  readonly props: Readonly<Props>
  readonly text?: string
  /** Left out for what was not painted. */
  readonly bounds?: ElementBounds
  readonly children: readonly MountedElement[]
}

const NONE: readonly MountedElement[] = []
const NO_PROPS: Props = {}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null

function boundsOf(value: unknown): ElementBounds | undefined {
  if (!isRecord(value)) return undefined
  const { x, y, width, height } = value
  return typeof x === "number" &&
    typeof y === "number" &&
    typeof width === "number" &&
    typeof height === "number"
    ? { x, y, width, height }
    : undefined
}

/**
 * The elements of a renderer, from its root on, or `null` where none is mounted or the renderer
 * cannot tell. It walks the whole tree, so it is for a screen reader or a tool, not for a frame.
 */
export function readElements(renderer: NativeRenderer): MountedElement | null {
  const instances = mountedElements(renderer)
  if (!instances || !renderer.getAutomationTree) return null
  const read = (value: unknown): MountedElement | null => {
    if (!isRecord(value) || typeof value.id !== "number") return null
    const { id, type, text, children } = value
    const bounds = boundsOf(value.bounds)
    return {
      id,
      type: typeof type === "string" ? type : "",
      props: instances.get(id)?.props ?? NO_PROPS,
      ...(typeof text === "string" ? { text } : {}),
      ...(bounds ? { bounds } : {}),
      children: Array.isArray(children)
        ? children.map(read).filter((child) => child !== null)
        : NONE,
    }
  }
  const tree: unknown = JSON.parse(renderer.getAutomationTree())
  return read(tree)
}

/** Does what a click on the element does, wherever it is. False where nothing listens. */
export function pressElement(renderer: NativeRenderer, id: number): boolean {
  return createRendererState(renderer).dispatch({ elementId: id, eventType: "click" })
}

/** Does what a key does in the element, which need not have the keyboard. */
export function sendKey(renderer: NativeRenderer, id: number, key: string): boolean {
  return createRendererState(renderer).dispatch({ elementId: id, eventType: "keyDown", key })
}
