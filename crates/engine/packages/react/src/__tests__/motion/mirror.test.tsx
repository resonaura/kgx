/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { readFile } from "node:fs/promises"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"
import { decodePixels } from "../../testing/pixels.js"
import { SHOTS_DIR } from "../test-utils.js"

const describeNative = hasNativeTestRenderer ? describe : describe.skip

const place = (left: number, top: number, width: number, height = width) =>
  ({ position: "absolute", left, top, width, height }) as const

const RED = "#ff0000"
const BLUE = "#0000ff"

/** A window of rows, red but for its lower half, with a mirror of a quarter of its size. */
function Page({ lower, moved = 0 }: { lower: string; moved?: number }) {
  return (
    <div style={{ width: 300, height: 300, backgroundColor: "#000000" }}>
      <div style={{ ...place(0, 0, 0), transform: { translateX: moved } }}>
        <div mirrorName="window" style={{ ...place(100, 100, 160), overflow: "hidden" }}>
          {Array.from({ length: 16 }, (_, at) => (
            <div
              key={at}
              style={{ width: 160, height: 10, backgroundColor: at < 8 ? RED : lower }}
            />
          ))}
        </div>
      </div>
      <div style={{ ...place(10, 10, 60), overflow: "hidden" }}>
        <mirror source="window" style={place(10, 10, 40)} />
      </div>
      <mirror source="nothing" style={place(200, 10, 40)} />
    </div>
  )
}

describeNative("a mirror", () => {
  it("shows its source as it is now, wherever that has gone", async () => {
    const root = createTestRoot({ width: 300, height: 300 })
    let shot = 0
    const show = async (page: React.ReactElement) => {
      root.render(page)
      root.renderer.flush()
      const file = path.join(SHOTS_DIR, `mirror-${shot++}.png`)
      root.renderer.captureScreenshot(file)
      const { data, width } = decodePixels(await readFile(file))
      return (x: number, y: number) => {
        const scale = width / 300
        const at = (Math.round(y * scale) * width + Math.round(x * scale)) * 4
        const [red = 0, green = 0, blue = 0] = data.subarray(at, at + 3)
        return red > 200 && green < 50 ? "red" : blue > 200 && green < 50 ? "blue" : "none"
      }
    }
    const first = await show(<Page lower={BLUE} />)
    // The source itself, the two halves of the mirror, beside the mirror, and one without a source.
    expect([first(180, 120), first(180, 240)]).toEqual(["red", "blue"])
    expect([first(40, 25), first(40, 55), first(15, 40)]).toEqual(["red", "blue", "none"])
    expect(first(220, 30)).toBe("none")

    // Nothing about the mirror has changed.
    const second = await show(<Page lower={RED} />)
    expect([second(40, 25), second(40, 55)]).toEqual(["red", "red"])

    const third = await show(<Page lower={BLUE} moved={-60} />)
    expect([third(60, 240), third(250, 240)]).toEqual(["blue", "none"])
    expect([third(40, 25), third(40, 55)]).toEqual(["red", "blue"])
    root.unmount()
  })
})
