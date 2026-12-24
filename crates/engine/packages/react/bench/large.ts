/* SPDX-License-Identifier: Apache-2.0. */

/** Large layouts without a virtual list: every element is in the tree and most are in the window. */
import { createElement, type ReactNode, useState } from "react"
import { flushSync } from "@kgx/react"
import { box, DARK, fill, type Scene, word } from "./parts.ts"

/**
 * One element that changes by itself, as a leaf with a state of its own does in an app. The rest of
 * the tree is not rendered again, so a step costs what the change costs.
 */
function live(draw: (value: number) => ReactNode) {
  let set: (value: number) => void = () => undefined
  const Leaf = () => {
    const [value, change] = useState(0)
    set = change
    return draw(value)
  }
  return { node: createElement(Leaf, { key: "live" }), set: (value: number) => flushSync(() => set(value)) }
}

const label = (key: number | string, text: string) =>
  box(key, { color: DARK.text, fontSize: 9, lineHeight: 11 }, text)

/** Columns of boxes inside boxes, `depth` levels each, with a label on every level. */
function nested(depth: number, inner: ReactNode): ReactNode {
  let node = inner
  for (let level = depth; level > 0; level--) {
    node = box(
      "level",
      { display: "flex", flexDirection: level % 2 ? "column" : "row", gap: 1, paddingLeft: 1, minWidth: 0 },
      label("label", `${level}`),
      node,
    )
  }
  return node
}

const deep = (inner: ReactNode) =>
  box(
    "deep",
    { ...fill, flexDirection: "row", flexWrap: "wrap", gap: 4, backgroundColor: DARK.page },
    ...Array.from({ length: 40 }, (_, index) =>
      box(index, { width: 140, flexShrink: 0 }, nested(40, index === 20 ? inner : label("leaf", word(index)))),
    ),
  )

const chip = (index: number, text = `${word(index)} ${index}`) =>
  box(
    index,
    {
      display: "flex",
      paddingLeft: 3,
      paddingRight: 3,
      borderRadius: 4,
      backgroundColor: DARK.card,
      color: DARK.text,
      fontSize: 8,
      lineHeight: 10,
    },
    text,
  )

/** A single row that wraps, with every child of its own width. */
const wide = (inner: ReactNode) =>
  box(
    "wide",
    { ...fill, flexWrap: "wrap", alignContent: "flex-start", gap: 2, backgroundColor: DARK.page },
    ...Array.from({ length: 1500 }, (_, index) => chip(index)),
    inner,
    ...Array.from({ length: 1500 }, (_, index) => chip(1500 + index)),
  )

const grid = (inner: ReactNode) =>
  box(
    "grid",
    {
      display: "grid",
      gridTemplateColumns: 40,
      gap: 2,
      width: "100%",
      height: "100%",
      backgroundColor: DARK.page,
    },
    ...Array.from({ length: 2400 }, (_, index) => (index === 1200 ? inner : chip(index, `${index}`))),
  )

const SECTIONS = 60

/** Sections of cards, rows, text that wraps and bars: about 6,000 elements. */
function section(index: number, inner?: ReactNode): ReactNode {
  return box(
    index,
    {
      display: "flex",
      flexDirection: "column",
      gap: 2,
      width: "9.5%",
      padding: 3,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: DARK.line,
      backgroundColor: DARK.card,
    },
    label("title", `${word(index)} ${index}`),
    ...Array.from({ length: 12 }, (_, at) =>
      box(
        at,
        { display: "flex", flexDirection: "row", alignItems: "center", gap: 3 },
        box("dot", { width: 5, height: 5, flexShrink: 0, borderRadius: 3, backgroundColor: DARK.line }),
        box(
          "name",
          { flexGrow: 1, minWidth: 0, overflow: "hidden", color: DARK.text, fontSize: 8, lineHeight: 10 },
          `${word(index + at)} ${index * 12 + at}`,
        ),
        box(
          "track",
          { width: 20, height: 4, flexShrink: 0, borderRadius: 2, backgroundColor: DARK.line },
          box("bar", { width: `${(index * 7 + at * 13) % 101}%`, height: 4, backgroundColor: "#ffb340" }),
        ),
      ),
    ),
    inner ?? label("foot", `Every room of the ${word(index).toLowerCase()} in one place`),
  )
}

const mixed = (inner?: ReactNode, width: number | string = "100%") =>
  box(
    "mixed",
    { ...fill, width, flexWrap: "wrap", alignContent: "flex-start", gap: 4, backgroundColor: DARK.page },
    ...Array.from({ length: SECTIONS }, (_, index) => section(index, index === 30 ? inner : undefined)),
  )

const text = (turn: number) =>
  box(
    "text",
    { ...fill, flexWrap: "wrap", alignContent: "flex-start", gap: 4, backgroundColor: DARK.page },
    ...Array.from({ length: 600 }, (_, index) =>
      box(
        index,
        { width: 94, color: DARK.text, fontSize: 8, lineHeight: 10 },
        `${word(index)} ${index} was ${(index * 31 + turn * 7) % 997} and is now ${turn} of ${index}`,
      ),
    ),
  )

const deepLeaf = live((value) => label("live", `${word(value)} ${value}`))
const wideLeaf = live((value) => chip(3000, `${word(value)} ${value}`))
const gridLeaf = live((value) => chip(1200, `${value}`))
const growing = live((value) => label("live", `${word(value)} `.repeat(1 + (value % 12))))
const steady = live((value) =>
  box("live", { width: 60, height: 11, flexShrink: 0, color: DARK.text, fontSize: 9, lineHeight: 11 }, `${value}`),
)
const tinted = live((value) =>
  box("live", { height: 11, backgroundColor: value % 2 ? "#ffb340" : "#40b3ff" }),
)

export const LARGE: readonly Scene[] = [
  {
    name: "large: 40 columns 40 deep, one leaf changes",
    start: deep(deepLeaf.node),
    step: (_, index) => deepLeaf.set(index),
  },
  {
    name: "large: 3,000 chips that wrap, one changes its width",
    start: wide(wideLeaf.node),
    step: (_, index) => wideLeaf.set(index),
  },
  {
    name: "large: grid of 2,400 cells, one changes",
    start: grid(gridLeaf.node),
    step: (_, index) => gridLeaf.set(index),
  },
  {
    name: "large: 60 mixed sections, one leaf grows",
    start: mixed(growing.node),
    step: (_, index) => growing.set(index),
  },
  {
    name: "large: 60 mixed sections, text of a fixed box",
    start: mixed(steady.node),
    step: (_, index) => steady.set(index),
  },
  {
    name: "large: 60 mixed sections, color of one box",
    start: mixed(tinted.node),
    step: (_, index) => tinted.set(index),
  },
  {
    name: "large: 60 mixed sections, resized",
    start: mixed(),
    step: (window, index) => window.render(mixed(undefined, 900 + (index % 60) * 5)),
  },
  {
    name: "large: 600 paragraphs, all rewritten",
    start: text(0),
    step: (window, index) => window.render(text(index)),
  },
]
