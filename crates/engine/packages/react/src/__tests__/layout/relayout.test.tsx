/* SPDX-License-Identifier: Apache-2.0. */

import { readFile } from "node:fs/promises"
import path from "node:path"
import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"
import { decodePixels } from "../../testing/pixels.js"
import { SHOTS_DIR } from "../test-utils.js"

const describeNative = hasNativeTestRenderer ? describe : describe.skip

/** What one frame shows. Every step changes one of these, so that the rest is left as it was. */
interface Shown {
  grown: number
  wide: boolean
  fontSize: number
  added: number
  wrap: boolean
  tint: boolean
  scroll: number
  shrink: boolean
  mark: number
}
const FIRST: Shown = {
  grown: 0,
  wide: false,
  fontSize: 10,
  added: 0,
  wrap: false,
  tint: false,
  scroll: 0,
  shrink: false,
  mark: 0,
}

const line = { display: "flex", flexDirection: "row", alignItems: "center", gap: 3 } as const

/** A card with more than enough elements to be replayed on its own. */
function Card({ index, note, tint }: { index: number; note?: string; tint?: boolean }) {
  return (
    <div
      testId={`card-${index}`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 2,
        padding: 4,
        borderRadius: 5,
        borderWidth: 1,
        borderColor: "#556",
        backgroundColor: tint ? "#542" : "#223",
      }}
    >
      {Array.from({ length: 4 }, (_, at) => (
        <div key={at} style={line}>
          <div style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: "#8af" }} />
          <div testId={`name-${index}-${at}`} style={{ flexGrow: 1, minWidth: 0 }}>
            {`Row ${at} of the card ${index} with a text that wraps when there is no room`}
          </div>
          <div style={{ width: `${10 + at * 7}%`, height: 4, backgroundColor: "#fb4" }} />
        </div>
      ))}
      {note ? <text testId={`note-${index}`}>{note}</text> : null}
    </div>
  )
}

function Page({ shown }: { shown: Shown }): ReactNode {
  const cards = (from: number, count: number) =>
    Array.from({ length: count }, (_, at) => <Card key={from + at} index={from + at} />)
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "row",
        width: "100%",
        height: "100%",
        color: "#fff",
        fontSize: shown.fontSize,
        backgroundColor: "#111",
      }}
    >
      <div style={{ width: 1, backgroundColor: shown.mark % 2 ? "#282" : "#228" }} />
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 4,
          width: shown.wide ? 260 : 200,
          flexShrink: 0,
        }}
      >
        {Array.from({ length: shown.added }, (_, at) => (
          <Card key={`added-${at}`} index={900 + at} />
        ))}
        <Card index={0} note={"Longer. ".repeat(shown.grown)} tint={shown.tint} />
        {cards(1, 3)}
      </div>
      <div
        style={{
          display: "flex",
          flexWrap: shown.wrap ? "wrap" : "nowrap",
          alignContent: "flex-start",
          alignItems: "flex-start",
          gap: 4,
          flexGrow: 1,
          minWidth: 0,
        }}
      >
        {cards(10, 3)}
      </div>
      <div
        testId="scroller"
        style={{ width: 180, flexShrink: 0, height: "100%", overflowY: "scroll", scrollId: "list" }}
      >
        <div style={{ height: shown.shrink ? 10 : 90, backgroundColor: "#353" }} />
        {cards(20, 24)}
      </div>
    </div>
  )
}

const STEPS: readonly Partial<Shown>[] = [
  { grown: 1 },
  { grown: 9 },
  { tint: true },
  { grown: 2 },
  { wide: true },
  { wrap: true },
  { wide: false },
  { added: 1 },
  { added: 2 },
  { grown: 14 },
  { added: 0 },
  { shrink: true },
  { scroll: -330 },
  { shrink: false },
  { grown: 0 },
  { scroll: -900 },
  { shrink: true },
  { fontSize: 12 },
  { shrink: false, wrap: false },
  { scroll: -20 },
  { shrink: true, tint: false },
  { fontSize: 10 },
  { grown: 3 },
]

interface Frame {
  step: string
  bounds: string[]
  pixels: Buffer
  replayed: number
}

async function frames(incremental: boolean) {
  const { render, renderer, unmount } = createTestRoot()
  renderer.setIncrementalRendering(incremental)
  try {
    const out: Frame[] = []
    let shown = FIRST
    render(<Page shown={shown} />)
    renderer.getWindowSize()
    for (const [index, step] of STEPS.entries()) {
      // What is asked below draws whole frames, which leave no parts to replay. Draw one that does.
      shown = { ...shown, mark: index }
      render(<Page shown={shown} />)
      shown = { ...shown, ...step }
      if (step.scroll !== undefined)
        renderer.scrollTo(renderer.findByTestId("scroller")!.id, 0, step.scroll)
      render(<Page shown={shown} />)
      const { replayedElements } = renderer.getPerfMetrics()
      const ids = [0, 1, 2, 3, 10, 11, 12, 20, 21, 22, 23, 28, 34, 43, 900, 901]
      const names = ids.flatMap((id) => [`card-${id}`, `name-${id}-3`, `note-${id}`])
      const bounds = names.flatMap((name) => {
        const found = renderer.findByTestId(name)
        const box = found && renderer.getElementBounds(found.id)
        // A part that is drawn again may hold a little more of what is out of the window.
        return box && box.y < 800 && box.y + box.height > 0 ? [`${name}: ${box.x} ${box.y} ${box.width} ${box.height}`] : []
      })
      const file = path.join(SHOTS_DIR, `relayout-${incremental ? "kept" : "full"}-${index}.png`)
      renderer.captureScreenshot(file)
      const pixels = decodePixels(await readFile(file)).data
      const name = `${index} ${JSON.stringify(step)}`
      out.push({ step: name, bounds, pixels, replayed: replayedElements })
    }
    // A new font size draws everything once, and what is far below the window leaves the frame
    // when its new place is known.
    const last = renderer.findByTestId("card-43")!
    let drawsHidden = true
    for (let mark = 0; drawsHidden && mark < 6; mark++) {
      render(<Page shown={{ ...shown, mark }} />)
      drawsHidden = renderer.getElementBounds(last.id) !== null
    }
    return { out, drawsHidden }
  } finally {
    unmount()
  }
}

describeNative("layout that changes in a part of the tree", () => {
  afterEach(() => {
    const { renderer, unmount } = createTestRoot()
    renderer.setIncrementalRendering(null)
    unmount()
  })

  // It takes and compares 46 pictures.
  it("is drawn as if everything was built again", async () => {
    const { out: full } = await frames(false)
    const { out: kept, drawsHidden } = await frames(true)
    for (const [index, frame] of kept.entries()) {
      const expected = full[index]!
      expect(frame.bounds, `bounds after ${frame.step}`).toEqual(expected.bounds)
      expect(frame.pixels.equals(expected.pixels), `pixels after ${frame.step}`).toBe(true)
    }
    expect(drawsHidden, "a card far below the window is drawn").toBe(false)
    const replayed = kept.filter((frame) => frame.replayed > 0).length
    expect(replayed, "frames that replayed a part of the tree").toBeGreaterThan(STEPS.length / 2)
  }, 120_000)
})
