/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { afterEach, describe, expect, it } from "vitest"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"

const PANEL = 300
const column = { display: "flex", flexDirection: "column" } as const

const lines = (count: number) =>
  Array.from({ length: count }, (_, line) => (
    <div key={line} style={{ height: 1, flexShrink: 0, backgroundColor: "#777" }} />
  ))

const page = (mark: number) => (
  <div style={{ ...column, width: 400, height: 400 }}>
    <div style={{ height: 20, backgroundColor: mark % 2 ? "#333" : "#444" }} />
    <div style={{ display: "flex", flexDirection: "row", height: 380 }}>
      <div testId="panel" style={{ ...column, width: 100 }}>
        {lines(PANEL)}
      </div>
      <div style={{ width: 300, height: 380, overflowY: "scroll" }}>
        {Array.from({ length: 12 }, (_, card) => (
          <div key={card} testId={`card-${card}`} style={{ ...column, height: 80, flexShrink: 0 }}>
            {lines(10)}
          </div>
        ))}
      </div>
    </div>
  </div>
)

describe.skipIf(!hasNativeTestRenderer)("a page that stood still", () => {
  let root: ReturnType<typeof createTestRoot> | undefined
  afterEach(() => root?.unmount())

  it("keeps the layers in it for the first step of a scroll", () => {
    root = createTestRoot({ width: 400, height: 400 })
    const { renderer } = root
    renderer.setIncrementalRendering(true)
    // What changes is beside the panel and the list, which are shown once more as one layer.
    for (let mark = 0; mark < 6; mark += 1) {
      root.render(page(mark))
      renderer.flush()
    }
    const still = renderer.getPerfMetrics()
    expect(still.builtElements).toBeLessThan(10)
    expect(still.replayedElements).toBeGreaterThan(PANEL)

    renderer.resetPerfMetrics()
    renderer.dispatchScrollWheel(200, 200, 0, -4)
    const first = renderer.getPerfMetrics()
    expect(first.builtElements).toBeLessThan(PANEL)
    expect(first.replayedElements).toBeGreaterThan(PANEL)
    const card = renderer.findByTestId("card-1")
    expect(card && renderer.getElementBounds(card.id)?.y).toBe(20 + 80 - 4)
  })
})
