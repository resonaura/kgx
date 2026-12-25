/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from "node:fs/promises"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"
import { decodePixels } from "../../testing/pixels.js"
import { SHOTS_DIR } from "../test-utils.js"

const describeNative = hasNativeTestRenderer ? describe : describe.skip

const box = (left: number, top: number, size: number) =>
  ({ position: "absolute", left, top, width: size, height: size }) as const

/** More than enough elements to be recorded and replayed on their own. */
function Tiles() {
  return (
    <div style={{ ...box(100, 100, 80), backgroundColor: "#ff0000" }}>
      {Array.from({ length: 24 }, (_, at) => (
        <div key={at} style={{ width: 80, height: 3, backgroundColor: "#ff0000" }} />
      ))}
    </div>
  )
}

/** Shows the tiles in a box of a size, moved and scaled, and says where on the frame they are. */
function stage(name: string, size: number) {
  const root = createTestRoot({ width: 300, height: 300 })
  let shot = 0
  return async (transform: { translateX?: number; scale?: number }) => {
    root.render(
      <div style={{ width: 300, height: 300, backgroundColor: "#000000" }}>
        <div style={{ ...box(0, 0, size), transform }}>
          <Tiles />
        </div>
      </div>
    )
    root.renderer.flush()
    const file = path.join(SHOTS_DIR, `overflow-${name}-${shot++}.png`)
    root.renderer.captureScreenshot(file)
    const { data, width, height } = decodePixels(await readFile(file))
    const scale = width / 300
    const red = (x: number, y: number) => {
      const at = (Math.round(y * scale) * width + Math.round(x * scale)) * 4
      return (data[at] ?? 0) > 200 && (data[at + 1] ?? 255) < 50
    }
    expect(height).toBe(width)
    return { red }
  }
}

describeNative("what sticks out of an element with a transform", () => {
  it("is drawn when the element has no size", async () => {
    const show = stage("empty", 0)
    expect((await show({})).red(140, 140)).toBe(true)
    const moved = await show({ translateX: -60 })
    expect([moved.red(80, 140), moved.red(170, 140)]).toEqual([true, false])
    const halved = await show({ scale: 0.5 })
    expect([halved.red(70, 70), halved.red(140, 140)]).toEqual([true, false])
    expect((await show({})).red(140, 140)).toBe(true)
  })

  it("is drawn past the edge of a small element", async () => {
    const show = stage("small", 20)
    const moved = await show({ translateX: 30 })
    expect([moved.red(170, 140), moved.red(110, 140)]).toEqual([true, false])
  })

  it("comes back after the element was out of the frame", async () => {
    const show = stage("away", 200)
    expect((await show({ translateX: 1 })).red(140, 140)).toBe(true)
    expect((await show({ translateX: 900 })).red(140, 140)).toBe(false)
    expect((await show({ translateX: 900.5 })).red(140, 140)).toBe(false)
    expect((await show({ translateX: 1 })).red(140, 140)).toBe(true)
  })
})
