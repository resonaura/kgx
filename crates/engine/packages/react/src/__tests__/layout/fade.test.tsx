/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { mkdirSync } from "node:fs"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { expect, it } from "vitest"
import { motion } from "../../index.js"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"
import { decodePixels } from "../../testing/pixels.js"
import { SHOTS_DIR } from "../test-utils.js"

const picture = (color: string) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="${color}"/></svg>`
  )}`

it.skipIf(!hasNativeTestRenderer)("a picture fades by the clock of the engine", async () => {
  mkdirSync(SHOTS_DIR, { recursive: true })
  const root = createTestRoot({ width: 40, height: 40 })
  const { renderer } = root
  const show = async (color: string) => {
    root.render(<img src={picture(color)} transitionMs={2000} style={{ width: 40, height: 40 }} />)
    for (let frame = 0; frame < 20; frame += 1) {
      renderer.flush()
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
  }
  const red = async () => {
    const file = path.join(SHOTS_DIR, "fade.png")
    renderer.captureScreenshot(file)
    const { data, width } = decodePixels(await readFile(file))
    return data[(Math.floor(width / 2) * width + Math.floor(width / 2)) * 4]
  }
  await show("#000000")
  renderer.clockPause()
  await show("#ff0000")
  expect(await red()).toBe(0)
  renderer.clockFastForward(2100)
  renderer.flush()
  expect(await red()).toBeGreaterThan(200)
  root.unmount()
})

it.skipIf(!hasNativeTestRenderer)("a layer fades out together with what is around it", async () => {
  mkdirSync(SHOTS_DIR, { recursive: true })
  const root = createTestRoot({ width: 40, height: 40 })
  const { renderer } = root
  const page = (mark: number, opacity: number) => (
    <div style={{ width: 40, height: 40, backgroundColor: mark % 2 ? "#000000" : "#000001" }}>
      <div style={{ width: 40, height: 40 }}>
        <motion.div initial={false} animate={{ opacity }} transition={{ duration: 1, ease: "linear" }}>
          <div style={{ width: 40, height: 40, backgroundColor: "#ff0000" }}>
            {Array.from({ length: 12 }, (_, line) => (
              <div key={line} style={{ height: 1 }} />
            ))}
          </div>
        </motion.div>
      </div>
      <div style={{ height: 10, overflowY: "scroll" }} />
    </div>
  )
  const red = async () => {
    const file = path.join(SHOTS_DIR, "fade-layer.png")
    renderer.captureScreenshot(file)
    const { data, width } = decodePixels(await readFile(file))
    return data[(Math.floor(width / 2) * width + Math.floor(width / 2)) * 4]
  }
  renderer.setIncrementalRendering(true)
  for (let mark = 0; mark < 4; mark += 1) {
    root.render(page(mark, 1))
    renderer.flush()
  }
  expect(await red()).toBe(255)
  renderer.clockPause()
  root.render(page(3, 0))
  renderer.flush()
  for (const _step of [1, 2]) {
    renderer.clockFastForward(300)
    renderer.flush()
    renderer.flush()
    const kept = await red()
    renderer.setIncrementalRendering(false)
    expect(kept).toBe(await red())
    expect(kept).toBeLessThan(250)
    renderer.setIncrementalRendering(true)
    renderer.flush()
    renderer.flush()
  }
  root.unmount()
})

it.skipIf(!hasNativeTestRenderer)("the edge of a scroller fades by the clock of the engine", async () => {
  mkdirSync(SHOTS_DIR, { recursive: true })
  const root = createTestRoot({ width: 40, height: 80 })
  const { renderer } = root
  root.render(
    <div style={{ width: 40, height: 80, backgroundColor: "#000000" }}>
      <div
        testId="list"
        style={{ height: 80, overflowY: "scroll", scrollShadow: { size: 40, transitionMs: 180 } }}
      >
        <div style={{ height: 400, flexShrink: 0, backgroundColor: "#ff0000" }} />
      </div>
    </div>
  )
  renderer.flush()
  const top = async () => {
    const file = path.join(SHOTS_DIR, "fade-edge.png")
    renderer.captureScreenshot(file)
    const { data, width } = decodePixels(await readFile(file))
    return data[(Math.floor((width / 40) * 6) * width + Math.floor(width / 2)) * 4]
  }
  expect(await top()).toBeGreaterThan(240)
  renderer.clockPause()
  const list = renderer.findByTestId("list")
  if (!list) throw new Error("no list")
  renderer.scrollTo(list.id, 0, -200)
  renderer.flush()
  const start = await top()
  await new Promise((resolve) => setTimeout(resolve, 60))
  renderer.flush()
  expect(await top()).toBe(start)
  renderer.clockFastForward(45)
  renderer.flush()
  const middle = await top()
  for (let step = 0; step < 8; step += 1) {
    renderer.clockFastForward(40)
    renderer.flush()
  }
  const end = await top()
  expect(middle).toBeLessThan(start)
  expect(end).toBeLessThan(middle)
  root.unmount()
})
