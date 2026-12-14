/* SPDX-License-Identifier: Apache-2.0. */
import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createElement as h } from "react"
import {
  createTestRoot,
  cleanupTestRoots,
  hasNativeTestRenderer,
  type TestRoot,
} from "@kgx/react/testing"
import { decodePixels } from "../src/testing/pixels.ts"

if (!hasNativeTestRenderer)
  throw new Error("Real native test renderer required; isolation is not verified")
const directory = mkdtempSync(join(tmpdir(), "kgx-instances-"))
const roots: TestRoot[] = []
const clicks = new Map<string, number>()
let passed = false
let closeOnClick: TestRoot | undefined
function open(label: string, color: string, width: number, height: number) {
  const root = createTestRoot({ width, height })
  roots.push(root)
  root.render(
    h(
      "div",
      {
        testId: label,
        onClick: () => {
          clicks.set(label, (clicks.get(label) ?? 0) + 1)
          if (closeOnClick === root) root.unmount()
        },
        style: { width, height, backgroundColor: color },
      },
      h("text", { style: { color: "#ffffff", fontSize: 18 } }, label),
    ),
  )
  return root
}
function frame(root: TestRoot, name: string, rgb: readonly number[]) {
  const path = join(directory, `${name}.png`)
  root.renderer.captureScreenshot(path)
  const pixels = decodePixels(readFileSync(path))
  const sample = pixels.at(Math.floor(pixels.width * 0.75), Math.floor(pixels.height * 0.75))
  assert.deepEqual(sample, [...rgb, 255], `Wrong GPU frame for ${name}`)
}
try {
  const first = open("Alpha", "#df2438", 240, 160)
  assert.ok(first.renderer.getAllText().includes("Alpha"))
  const second = open("Bravo", "#2458df", 320, 200)
  assert.ok(
    first.renderer.getAllText().includes("Alpha"),
    "Creating the second renderer destroyed the first retained root",
  )
  const third = open("Charlie", "#24bd58", 400, 240)
  for (const [root, label, width, height] of [
    [first, "Alpha", 240, 160],
    [second, "Bravo", 320, 200],
    [third, "Charlie", 400, 240],
  ] as const) {
    assert.deepEqual(root.renderer.getWindowSize(), { width, height })
    assert.ok(
      root.renderer.getPaintedText().includes(label),
      `Painted text belongs to another renderer: ${label}`,
    )
    const target = root.renderer.findByTestId(label)
    assert.ok(target)
    const bounds = root.renderer.getElementBounds(target.id)
    assert.ok(bounds)
    root.renderer.nativeSimulateClick(
      bounds.x + bounds.width * 0.75,
      bounds.y + bounds.height * 0.75,
    )
    assert.equal(clicks.get(label), 1)
  }
  assert.deepEqual(
    [...clicks],
    [
      ["Alpha", 1],
      ["Bravo", 1],
      ["Charlie", 1],
    ],
  )
  frame(first, "alpha", [223, 36, 56])
  frame(second, "bravo", [36, 88, 223])
  frame(third, "charlie", [36, 189, 88])
  closeOnClick = second
  second.renderer.nativeSimulateClick(240, 150)
  assert.equal(clicks.get("Bravo"), 2)
  assert.deepEqual(second.renderer.getAllText(), [])
  assert.throws(() => second.renderer.flush(), /disposed|not initialized/i)
  frame(first, "alpha-after-middle-close", [223, 36, 56])
  frame(third, "charlie-after-middle-close", [36, 189, 88])
  first.renderer.writeToClipboard("first clipboard")
  assert.equal(first.renderer.readFromClipboard(), "first clipboard")
  assert.equal(third.renderer.readFromClipboard(), null)
  first.renderer.clockPause()
  third.renderer.clockPause()
  assert.equal(first.renderer.clockSet(1234), 1234)
  assert.equal(third.renderer.clockSet(5678), 5678)
  assert.equal(first.renderer.clockFastForward(100), 1334)
  assert.equal(third.renderer.clockPause(), 5678)
  first.unmount()
  frame(third, "charlie-alone", [36, 189, 88])
  third.unmount()
  const reopened = open("Delta", "#7345ac", 280, 180)
  frame(reopened, "delta", [115, 69, 172])
  const another = open("Echo", "#ae8234", 260, 180)
  frame(another, "echo", [174, 130, 52])
  cleanupTestRoots()
  cleanupTestRoots()
  for (const root of [reopened, another]) {
    assert.throws(() => root.renderer.flush(), /disposed/i)
    assert.equal(root.renderer.getRetainedElementCount(), 0)
  }
  passed = true
  console.log(
    "PASS real native renderer instances: independent retained/painted trees, dimensions, hit testing, RGBA, test clipboards/clocks, middle-owner disposal and reopen",
  )
} finally {
  for (const root of roots.reverse()) root.unmount()
  if (passed) rmSync(directory, { recursive: true, force: true })
  else console.error(`Native instance evidence retained at ${directory}`)
}
