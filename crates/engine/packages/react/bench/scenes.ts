/* SPDX-License-Identifier: Apache-2.0. */

/**
 * Heavy scenes in a real window: what one step of each costs from the change to the drawn frame.
 *
 *   node bench/scenes.ts [steps]
 *   KGX_SCENE=large node bench/scenes.ts 60     only the scenes with that in their name
 *
 * Every step is drawn at once and not at the next refresh of the display, so that the numbers do
 * not depend on the screen. `step` is the whole of it (React, the change of the tree and the frame),
 * and `reconcile` is what of it is not the frame. The others are what the engine says about the last
 * frame: `build` makes the elements and asks for their layout, `prepaint` solves the layout and places
 * them. `solve` and `text` are parts of those two: the layout itself with the text it measures, and the
 * shaping of lines that no cache held. `processor` is the time the process used in a step on average,
 * which other programs disturb less than the clock. GPU time, missed refreshes and the time
 * from the key to the screen are not measured: the engine does not count them.
 */
import "./production.ts"
import { createElement, type ReactNode } from "react"
import { openWindow, type KgxWindow } from "@kgx/react"
import { LARGE } from "./large.ts"
import { box, DARK, fill, LIGHT, type Look, type Scene, word } from "./parts.ts"

const STEPS = Number(process.argv[2] ?? 240)
const WARM = 30
const SIZE = { width: 1200, height: 800 }

function row(index: number, look: Look, value = index): ReactNode {
  return box(
    index,
    {
      display: "flex",
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      height: 32,
      flexShrink: 0,
      paddingLeft: 8 + (index % 5) * 14,
      paddingRight: 8,
      borderBottomWidth: 1,
      borderColor: look.line,
    },
    box("dot", { width: 12, height: 12, flexShrink: 0, borderRadius: 6, backgroundColor: look.line }),
    box("name", { flexGrow: 1, minWidth: 0, color: look.text }, `${word(index)} ${index}`),
    box("value", { color: look.text, opacity: 0.6 }, `${value}%`),
  )
}

const rows = (from: number, count: number, look: Look, turn = 0) =>
  Array.from({ length: count }, (_, at) => row(from + at, look, (from + at + turn) % 101))

function list(count: number, look: Look, turn = 0): ReactNode {
  return createElement(
    "virtual-list",
    {
      estimatedItemHeight: 32,
      style: { width: "100%", height: "100%", backgroundColor: look.page },
    },
    ...rows(0, count, look, turn),
  )
}

/** A tree of files beside a table and its details, each with a scroll of its own. */
function panes(left: number, look: Look): ReactNode {
  const pane = (key: string, style: object, from: number, count: number) =>
    box(
      key,
      { height: "100%", overflowY: "scroll", borderRightWidth: 1, borderColor: look.line, ...style },
      box("rows", { display: "flex", flexDirection: "column" }, ...rows(from, count, look)),
    )
  return box(
    "panes",
    { ...fill, flexDirection: "row", backgroundColor: look.page },
    pane("tree", { width: left, flexShrink: 0 }, 0, 400),
    box(
      "right",
      { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
      box("table", { flexGrow: 1, minHeight: 0 }, pane("inner", {}, 400, 400)),
      box("details", { height: 240, flexShrink: 0 }, pane("inner", {}, 800, 100)),
    ),
  )
}

/** Cards of a home, of which a few get a new value in every step. */
function dashboard(turn: number, look: Look): ReactNode {
  return box(
    "cards",
    { ...fill, flexWrap: "wrap", gap: 10, padding: 12, backgroundColor: look.page },
    ...Array.from({ length: 80 }, (_, index) => {
      const value = index % 8 === turn % 8 ? (index * 7 + turn) % 101 : (index * 7) % 101
      return box(
        index,
        {
          display: "flex",
          flexDirection: "column",
          gap: 6,
          width: 134,
          height: 84,
          padding: 10,
          borderRadius: 16,
          borderWidth: 1,
          borderColor: look.line,
          backgroundColor: look.card,
          boxShadow: { offsetX: 0, offsetY: 4, blurRadius: 14, spreadRadius: 0, color: "rgba(0,0,0,0.25)" },
        },
        box("name", { color: look.text }, word(index)),
        box("value", { color: look.text, opacity: 0.6 }, `${value}%`),
        box(
          "track",
          { height: 6, borderRadius: 3, backgroundColor: look.line },
          box("bar", { width: `${value}%`, height: 6, borderRadius: 3, backgroundColor: "#ffb340" }),
        ),
      )
    }),
  )
}

/** Panes of glass over each other and over what moves below them. */
function glass(turn: number, look: Look): ReactNode {
  return box(
    "glass",
    { ...fill, position: "relative" },
    dashboard(turn, look),
    ...Array.from({ length: 8 }, (_, index) =>
      box(
        `pane-${index}`,
        {
          position: "absolute",
          left: 60 + index * 90,
          top: 40 + index * 60,
          width: 420,
          height: 260,
          borderRadius: 24,
          backdropFilter: "blur(24px)",
          backgroundColor: "rgba(40,44,54,0.45)",
        },
        `Pane ${index}`,
      ),
    ),
  )
}

const wheel = (window: KgxWindow, x: number, dx: number, dy: number, phase = "moved") =>
  window.renderer.simulateScrollWheel(x, 400, dx, dy, undefined, phase)

const SCENES: readonly Scene[] = [
  {
    name: "10,000 rows, fast scroll",
    start: list(10_000, DARK),
    step: (window, index) => wheel(window, 600, 0, index % 80 < 60 ? -900 : 700),
  },
  {
    name: "10,000 rows, scrolled while values change",
    start: list(10_000, DARK),
    step: (window, index) => {
      if (index % 10 === 0) window.render(list(10_000, DARK, index))
      wheel(window, 600, 0, -240)
    },
  },
  {
    name: "three panes of 900 rows, a divider dragged",
    start: panes(300, DARK),
    step: (window, index) => window.render(panes(220 + (index % 100) * 3, DARK)),
  },
  {
    name: "three panes of 900 rows, pushed past both ends",
    start: panes(300, DARK),
    step: (window, index) =>
      wheel(window, index % 2 ? 150 : 700, index % 3 ? 0 : 40, index % 40 < 20 ? 400 : -400),
  },
  {
    name: "80 live cards, ten values a step",
    start: dashboard(0, DARK),
    step: (window, index) => window.render(dashboard(index, DARK)),
  },
  {
    name: "80 cards change between light and dark",
    start: dashboard(0, DARK),
    step: (window, index) => window.render(dashboard(0, index % 2 ? DARK : LIGHT)),
  },
  {
    name: "eight panes of glass over live cards",
    start: glass(0, DARK),
    step: (window, index) => window.render(glass(index, DARK)),
  },
  ...LARGE,
]

const at = (sorted: readonly number[], part: number) =>
  sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * part))] ?? 0
const spread = (values: readonly number[]) => {
  const sorted = values.toSorted((a, b) => a - b)
  return [0.5, 0.95, 0.99].map((part) => at(sorted, part).toFixed(2)).join(" / ")
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function measure(scene: Scene) {
  const opened = performance.now()
  const window = openWindow(scene.start, { title: scene.name, ...SIZE, focus: false })
  const draw = () => window.renderer.getWindowSize(true)
  draw()
  const first = performance.now() - opened
  const steps: number[] = []
  const names = ["reconcile", "build", "prepaint", "solve", "text", "paint", "frame"] as const
  const phases = Object.fromEntries(names.map((name) => [name, [] as number[]])) as Record<
    (typeof names)[number],
    number[]
  >
  let built = 0
  let spent = 0
  for (let index = 0; index < WARM + STEPS; index++) {
    const drawn = window.renderer.getPerfMetrics().drawCount
    const before = process.cpuUsage()
    const from = performance.now()
    scene.step(window, index)
    // A change of the tree is drawn as it is made, and what only scrolls waits for a frame.
    if (window.renderer.getPerfMetrics().drawCount === drawn) draw()
    const took = performance.now() - from
    const cpu = process.cpuUsage(before)
    if (index < WARM) continue
    spent += cpu.user + cpu.system
    const metrics = window.renderer.getPerfMetrics()
    steps.push(took)
    phases.reconcile.push(took - metrics.totalDrawMs)
    phases.build.push(metrics.requestLayoutMs)
    phases.prepaint.push(metrics.prepaintMs)
    phases.solve.push(metrics.solveMs)
    phases.text.push(metrics.textMs)
    phases.paint.push(metrics.paintMs)
    phases.frame.push(metrics.totalDrawMs)
    built += metrics.builtElements
    // Lets the events of the window run, as they do between two frames.
    if (index % 8 === 0) await pause(0)
  }
  // What moves on by itself comes to rest first; then nothing may be drawn.
  await pause(1500)
  const rest = window.renderer.getPerfMetrics().drawCount
  await pause(1000)
  const result = {
    scene: scene.name,
    "first frame, ms": first.toFixed(0),
    "step p50/p95/p99, ms": spread(steps),
    ...Object.fromEntries(names.map((name) => [name, spread(phases[name])])),
    "processor, ms": (spent / STEPS / 1000).toFixed(2),
    "built elements": Math.round(built / STEPS),
    "draws at rest in 1 s": window.renderer.getPerfMetrics().drawCount - rest,
    "memory, MB": Math.round(process.memoryUsage.rss() / 2 ** 20),
  }
  return { window, result }
}

const only = process.env["KGX_SCENE"]
const keep = openWindow(createElement("div", null, "Scenes"), { width: 200, height: 100, focus: false })
const results: object[] = []
for (const scene of SCENES) {
  if (only && !scene.name.includes(only)) continue
  const { window, result } = await measure(scene)
  results.push(result)
  console.log(JSON.stringify(result))
  window.renderer.closeWindow()
  await window.closed
}
console.table(results)
keep.renderer.closeWindow()
// A window that is still closing would keep the process.
process.exit()
