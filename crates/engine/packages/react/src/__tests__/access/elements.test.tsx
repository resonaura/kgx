/* SPDX-License-Identifier: Apache-2.0. */
import React, { useState } from "react"
import { describe, expect, it } from "vitest"
import { pressElement, readElements, type MountedElement } from "../../index.js"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"

const describeNative = hasNativeTestRenderer ? describe : describe.skip

const find = (
  node: MountedElement | null,
  test: (one: MountedElement) => boolean
): MountedElement | undefined => {
  if (!node) return undefined
  if (test(node)) return node
  for (const child of node.children) {
    const found = find(child, test)
    if (found) return found
  }
  return undefined
}

function Lamp() {
  const [on, setOn] = useState(false)
  return (
    <div style={{ width: 200, height: 100 }}>
      <div
        role="switch"
        aria-label="Lamp"
        aria-checked={on}
        onClick={() => setOn(!on)}
        style={{ width: 80, height: 40 }}
      >
        <text>{on ? "On" : "Off"}</text>
      </div>
      {on && <text aria-label="Glow">It shines</text>}
    </div>
  )
}

describeNative("the elements of a renderer", () => {
  it("tells what they say of themselves, and presses them", () => {
    const { render, renderer, root } = createTestRoot()
    render(<Lamp />)
    const lamp = () => find(readElements(renderer), ({ props }) => props.role === "switch")
    expect(lamp()?.props["aria-checked"]).toBe(false)
    expect(lamp()?.bounds).toMatchObject({ x: 0, y: 0, width: 80, height: 40 })
    expect(find(lamp() ?? null, ({ text }) => text === "Off")).toBeDefined()

    expect(pressElement(renderer, lamp()?.id ?? 0)).toBe(true)
    render(<Lamp />)
    expect(lamp()?.props["aria-checked"]).toBe(true)
    const glow = () =>
      find(readElements(renderer), ({ props }) => props["aria-label"] === "Glow")
    const id = glow()?.id ?? 0
    expect(id).toBeGreaterThan(0)
    expect(pressElement(renderer, id)).toBe(false)
    root.unmount()
    expect(readElements(renderer)).toBeNull()
  })
})
