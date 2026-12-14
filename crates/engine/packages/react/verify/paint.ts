/* SPDX-License-Identifier: Apache-2.0. */
import { createElement } from "react"
import { mkdtemp, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { decodePixels } from "../src/testing/pixels.ts"
import { openWindow, type KgxWindow } from "@kgx/react"

function fixture(text: string): KgxWindow {
  return openWindow(
    createElement("div", { style: { padding: 20, fontSize: 20, userSelect: "text" } }, text),
    { title: `KGX paint ${text}`, width: 360, height: 160, focus: false },
  )
}

function drag(window: KgxWindow): string | null {
  const renderer = window.renderer
  renderer.simulateMouseDown(8, 30, 0)
  renderer.simulateMouseMove(320, 30, 0)
  renderer.simulateMouseUp(320, 30, 0)
  return renderer.getSelectedText()
}

async function wait(ready: () => boolean): Promise<void> {
  const deadline = Date.now() + 5000
  while (!ready()) {
    if (Date.now() > deadline) throw new Error("Link event did not arrive")
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

export async function verifyPaintWindows(): Promise<void> {
  const one = fixture("AAAAAlpha")
  const two = fixture("BBBBBravo")
  const directory = await mkdtemp(join(tmpdir(), "kgx-window-paint-"))
  const incremental = one.renderer.isIncrementalRenderingEnabled()
  let passed = false
  const capture = async (window: KgxWindow, name: string, requireReplay: boolean) => {
    const path = join(directory, `${name}.png`)
    window.renderer.captureScreenshot(path)
    if (requireReplay && window.renderer.getPerfMetrics().replayedSubtrees < 1)
      throw new Error(`The ${name} pixel comparison did not exercise cached replay`)
    return decodePixels(await readFile(path))
  }
  try {
    one.renderer.getWindowSize(true)
    two.renderer.getWindowSize(true)
    const selected = drag(one)
    if (selected !== "AAAAAlpha")
      throw new Error(`First window selected ${JSON.stringify(selected)}`)
    if (two.renderer.getSelectedText() !== null)
      throw new Error("The other window acquired a selection")
    one.renderer.getWindowSize(true)
    const next = drag(two)
    if (next !== "BBBBBravo") throw new Error(`Second window selected ${JSON.stringify(next)}`)
    one.renderer.clearSelection()
    two.renderer.clearSelection()
    one.renderer.setIncrementalRendering(false)
    const baselineOne = await capture(one, "one-full", false)
    const baselineTwo = await capture(two, "two-full", false)
    one.renderer.setIncrementalRendering(true)
    // Warm each cache, then alternate windows while replaying previous paint ranges.
    one.renderer.getWindowSize(true)
    two.renderer.getWindowSize(true)
    const replayOne = await capture(one, "one-replay", true)
    const replayTwo = await capture(two, "two-replay", true)
    for (const [name, full, replay] of [
      ["one", baselineOne, replayOne],
      ["two", baselineTwo, replayTwo],
    ] as const) {
      if (
        full.width !== replay.width ||
        full.height !== replay.height ||
        !Buffer.from(full.data).equals(Buffer.from(replay.data))
      )
        throw new Error(
          `Window ${name} cached replay differs from full-render RGBA pixels; evidence: ${directory}`,
        )
    }
    if (
      one.renderer.getPaintedText().join() !== "AAAAAlpha" ||
      two.renderer.getPaintedText().join() !== "BBBBBravo"
    )
      throw new Error("Cached text logs crossed windows")
    const links: string[] = []
    one.render(
      createElement(
        "div",
        { style: { padding: 20 } },
        createElement("markdown", {
          source: "[one](https://one.test)",
          onLinkClick: () => {
            links.push("one")
          },
        }),
      ),
    )
    two.render(
      createElement(
        "div",
        { style: { padding: 20 } },
        createElement("markdown", {
          source: "[two](https://two.test)",
          onLinkClick: () => {
            links.push("two")
          },
        }),
      ),
    )
    one.renderer.getWindowSize(true)
    two.renderer.getWindowSize(true)
    one.renderer.simulateMouseDown(24, 30, 0)
    two.renderer.simulateMouseUp(24, 30, 0)
    one.renderer.simulateClick(24, 30)
    await wait(() => links.includes("one"))
    await new Promise((resolve) => setImmediate(resolve))
    if (links.join() !== "one")
      throw new Error(`Cross-window release activated a link: ${links.join()}`)
    two.renderer.simulateClick(24, 30)
    await wait(() => links.length >= 2)
    if (links.join() !== "one,two")
      throw new Error(`Link handlers crossed windows: ${links.join()}`)
    const highlighted = (name: string, activeIndex: number) =>
      createElement(
        "div",
        {
          style: { padding: 20 },
          highlight: { query: "x", activeIndex },
        },
        createElement("markdown", { source: `x ${name} x` }),
        createElement("text", null, `x ${name} x`),
      )
    one.render(highlighted("one", 0))
    two.render(highlighted("two", 3))
    for (let frame = 0; frame < 2; frame++) {
      one.renderer.getWindowSize(true)
      two.renderer.getWindowSize(true)
      const first = one.renderer.getPaintedHighlights()
      const second = two.renderer.getPaintedHighlights()
      if (
        first.length !== 4 ||
        second.length !== 4 ||
        first.map((hit) => hit.active).join() !== "true,false,false,false" ||
        second.map((hit) => hit.active).join() !== "false,false,false,true" ||
        first.some((hit) => !hit.text.includes("one")) ||
        second.some((hit) => !hit.text.includes("two"))
      )
        throw new Error("Highlight numbering or frame snapshots crossed windows")
    }
    passed = true
  } finally {
    one.renderer.setIncrementalRendering(incremental)
    one.close()
    two.close()
    await Promise.all([one.closed, two.closed])
    if (passed) await rm(directory, { recursive: true, force: true })
    else console.error(`Paint evidence retained at ${directory}`)
  }
}
