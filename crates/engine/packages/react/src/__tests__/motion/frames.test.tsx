// SPDX-License-Identifier: Apache-2.0.
import { afterEach, beforeEach, expect, it } from "vitest"
import { createTestRoot, hasNativeTestRenderer, type TestRoot } from "../../testing.js"

let root: TestRoot
const frames = () => root.renderer.getPerfMetrics().drawCount

beforeEach((context) => {
  if (!hasNativeTestRenderer) return context.skip()
  root = createTestRoot({ width: 200, height: 100 })
  root.render(<div style={{ width: 20, height: 20 }} />)
  root.renderer.flush()
})

afterEach(() => root?.unmount())

it("shows many changed motion values with one frame", () => {
  const before = frames()
  for (let index = 0; index < 100; index++) root.renderer.setMotionValue(`frames-${index}`, index)
  expect(frames() - before).toBe(1)
  expect(root.renderer.getMotionValue("frames-99")).toBe(99)
})

it("draws nothing for a value that stays as it is", () => {
  root.renderer.setMotionValue("frames-same", 4)
  const before = frames()
  root.renderer.setMotionValue("frames-same", 4)
  expect(frames() - before).toBe(0)
})
