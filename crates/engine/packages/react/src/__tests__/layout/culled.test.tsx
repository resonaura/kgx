/* SPDX-License-Identifier: Apache-2.0. */

import type { ReactNode } from "react"
import { afterEach, describe, expect, it } from "vitest"
import type { StyleDesc } from "@kgx/native"
import { createTestRoot, hasNativeTestRenderer, type TestRoot } from "../../testing.js"

const describeNative = hasNativeTestRenderer ? describe : describe.skip

const WIDTH = 400
const HEIGHT = 300
const SIZE = 140
const COUNT = 30

function Item({ name, size, style }: { name: string; size: number; style?: StyleDesc }) {
  return (
    <div testId={name} style={{ display: "flex", width: size, height: size, flexShrink: 0, ...style }}>
      <div
        testId={`${name}-inner`}
        style={{ width: 20, height: 10, marginTop: 7, marginLeft: 5, backgroundColor: "#fff" }}
      />
    </div>
  )
}

interface ListProps {
  axis: "x" | "y"
  /** The size of the first item. */
  first?: number
  /** Something that changes without a change of layout, to have another frame built. */
  mark?: number
  style?: StyleDesc
}

function List({ axis, first = SIZE, mark = 0, style }: ListProps) {
  return (
    <div
      testId="list"
      style={{
        display: "flex",
        flexDirection: axis === "x" ? "row" : "column",
        overflowX: axis === "x" ? "scroll" : "hidden",
        overflowY: axis === "y" ? "scroll" : "hidden",
        width: WIDTH,
        height: HEIGHT,
        flexShrink: 0,
        ...style,
      }}
    >
      {Array.from({ length: COUNT }, (_, at) => (
        <Item
          key={at}
          name={`item-${at}`}
          size={at === 0 ? first : SIZE}
          style={{ backgroundColor: at === 0 && mark % 2 ? "#444" : "#666" }}
        />
      ))}
    </div>
  )
}

describeNative("an element that is too far from the view to be drawn", () => {
  let root: TestRoot
  afterEach(() => root.unmount())

  const id = (name: string) => root.renderer.findByTestId(name)!.id
  const painted = (name: string) => root.renderer.getElementBounds(id(name))
  const place = (name: string) => root.renderer.getLayoutBounds(id(name))
  /** Draws until what is far away is left out. */
  const settle = (page: (mark: number) => ReactNode) => {
    for (let mark = 1; mark < 5; mark += 1) {
      root.render(page(mark))
      root.renderer.getWindowSize()
      painted("list")
    }
  }

  for (const axis of ["x", "y"] as const) {
    const at = (start: number, across = 0) => (axis === "x" ? { x: start, y: across } : { x: across, y: start })

    it(`has a place along ${axis}, and keeps no painted bounds`, () => {
      root = createTestRoot({ width: WIDTH, height: HEIGHT })
      settle((mark) => <List axis={axis} mark={mark} />)
      for (const index of [8, 20, COUNT - 1]) {
        expect(painted(`item-${index}`)).toBeNull()
        const start = index * SIZE
        expect(place(`item-${index}`)).toMatchObject({ ...at(start), width: SIZE, height: SIZE })
        const inner = at(start)
        expect(place(`item-${index}-inner`)).toEqual({
          x: inner.x + 5,
          y: inner.y + 7,
          width: 20,
          height: 10,
        })
      }
      expect(place("item-1")).toEqual(painted("item-1"))
    })

    it(`has its place along ${axis} once the list was scrolled and moved`, () => {
      root = createTestRoot({ width: WIDTH, height: HEIGHT })
      const page = (top: number) => (mark: number) => (
        <div style={{ display: "flex", flexDirection: "column", paddingLeft: top / 2 }}>
          <div style={{ height: top }} />
          <List axis={axis} mark={mark} />
        </div>
      )
      settle(page(0))
      root.renderer.scrollTo(id("list"), axis === "x" ? -1000 : 0, axis === "y" ? -1000 : 0)
      settle(page(0))
      root.render(page(40)(0))
      const moved = at(29 * SIZE - 1000)
      expect(painted("item-29")).toBeNull()
      expect(place("item-29")).toMatchObject({ x: moved.x + 20, y: moved.y + 40 })
      expect(painted("item-0")).toBeNull()
      expect(place("item-0")).toMatchObject({ x: at(-1000).x + 20, y: at(-1000).y + 40 })
    })

    it(`follows a change of size before it along ${axis}`, () => {
      root = createTestRoot({ width: WIDTH, height: HEIGHT })
      settle((mark) => <List axis={axis} mark={mark} />)
      expect(painted("item-29")).toBeNull()
      // In the very frame that shows the change, and in the ones after it.
      for (const [mark, first] of [200, 200, 200, 90, 90].entries()) {
        root.render(<List axis={axis} first={first} mark={mark} />)
        expect(place("item-29"), `frame ${mark}`).toMatchObject(at(first + 28 * SIZE))
      }
    })

    it(`is scrolled to along ${axis}`, () => {
      root = createTestRoot({ width: WIDTH, height: HEIGHT })
      settle((mark) => <List axis={axis} mark={mark} />)
      root.renderer.scrollIntoView(id("item-20-inner"))
      const view = axis === "x" ? WIDTH : HEIGHT
      expect(painted("item-20")).toMatchObject(at(view - SIZE))
      root.renderer.scrollToItem(id("list"), 2)
      expect(painted("item-2")).toMatchObject(at(0))
    })
  }

  it("has a place in a scroll view in another one", () => {
    root = createTestRoot({ width: WIDTH, height: HEIGHT })
    const page = (mark: number) => (
      <div
        testId="outer"
        style={{ display: "flex", flexDirection: "column", height: HEIGHT, overflowY: "scroll" }}
      >
        {Array.from({ length: 12 }, (_, at) => (
          <Item key={at} name={`before-${at}`} size={100} style={{ opacity: mark % 2 ? 0.5 : 1 }} />
        ))}
        <List axis="x" mark={mark} style={{ height: 200 }} />
      </div>
    )
    settle(page)
    expect(painted("item-29")).toBeNull()
    expect(place("item-29")).toMatchObject({ x: 29 * SIZE, y: 1200 })
    root.renderer.scrollTo(id("outer"), 0, -1000)
    settle(page)
    expect(painted("item-0")).toMatchObject({ x: 0, y: 200 })
    expect(painted("item-29")).toBeNull()
    expect(place("item-29")).toMatchObject({ x: 29 * SIZE, y: 200 })
    root.renderer.scrollTo(id("list"), -500, 0)
    settle(page)
    expect(place("item-29")).toMatchObject({ x: 29 * SIZE - 500, y: 200 })
  })

  it("is drawn when what is above it makes room", () => {
    root = createTestRoot({ width: WIDTH, height: HEIGHT })
    root.renderer.setIncrementalRendering(true)
    const page = (above: number) => (mark: number) => (
      <div testId="list" style={{ width: WIDTH, height: HEIGHT, overflowY: "scroll" }}>
        <div style={{ height: above, backgroundColor: mark % 2 ? "#444" : "#666" }} />
        <div style={{ display: "grid", gridTemplateColumns: 2 }}>
          {Array.from({ length: 40 }, (_, at) => (
            <div key={at} testId={`cell-${at}`} style={{ height: 100 }} />
          ))}
        </div>
      </div>
    )
    settle(page(2000))
    expect(painted("cell-0")).toBeNull()
    root.render(page(40)(0))
    root.renderer.flush()
    root.renderer.flush()
    expect(painted("cell-0")?.y).toBe(40)
  })
})
