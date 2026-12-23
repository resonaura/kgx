/* SPDX-License-Identifier: Apache-2.0. */

/// Pointer events of an element whose filled child lies under the pointer, end to end.

import { beforeEach, describe, expect, it } from "vitest"
import React from "react"
import type { InteractiveEvent } from "@kgx/native"
import { Button } from "../../components/button.js"
import { createTestRoot, hasNativeTestRenderer } from "../../testing"

const describeNative = hasNativeTestRenderer ? describe : describe.skip

describeNative("pointer events around a filled child", () => {
  let root: ReturnType<typeof createTestRoot>
  let log: string[]
  const note = (name: string) => () => {
    log.push(name)
  }
  const take = () => log.splice(0)
  const press = (x: number, y: number) => {
    root.renderer.nativeSimulateMouseDown(x, y)
    root.renderer.nativeSimulateMouseUp(x, y)
  }
  const listeners = {
    onMouseEnter: note("enter"),
    onMouseLeave: note("leave"),
    onMouseDown: note("down"),
    onMouseUp: note("up"),
    onMouseMove: note("move"),
  }
  const filled = { width: 100, height: 40, backgroundColor: "#3366ff" }

  beforeEach(() => {
    root = createTestRoot()
    log = []
  })

  it("reach the wrapper", () => {
    root.render(
      <div style={{ width: 200, height: 200 }}>
        <div style={{ width: 100, height: 40 }} {...listeners}>
          <div style={filled} />
        </div>
      </div>,
    )
    root.renderer.nativeSimulateMouseMove(20, 20)
    expect(take().sort()).toEqual(["enter", "move"])
    press(20, 20)
    expect(take()).toEqual(["down", "up"])
    root.renderer.nativeSimulateMouseMove(150, 150)
    expect(take()).toEqual(["leave"])
  })

  it.each([
    ["an absolute filled layer", { position: "absolute", backgroundColor: "#ff0000" }],
    ["a fixed layer", { position: "fixed" }],
  ] as const)("do not pass through %s beside the wrapper", (_name, layer) => {
    root.render(
      <div style={{ width: 200, height: 200, position: "relative" }}>
        <div style={{ width: 100, height: 40 }} {...listeners} onClick={note("click")}>
          <div style={filled} onClick={note("child")} />
        </div>
        <div style={{ ...layer, top: 0, left: 0, width: 50, height: 40 }} />
      </div>,
    )
    root.renderer.nativeSimulateMouseMove(20, 20)
    press(20, 20)
    expect(take()).toEqual([])
    press(80, 20)
    expect(take()).toContain("click")
  })

  it("do not pass through a deferred popover to the element that holds it", () => {
    root.render(
      <div style={{ width: 200, height: 200 }}>
        <div style={{ width: 200, height: 100 }} {...listeners} onClick={note("click")}>
          <anchored position={{ x: 0, y: 0 }} deferred priority={1} occlude>
            <div style={filled} onClick={note("popover")} />
          </anchored>
        </div>
      </div>,
    )
    root.renderer.nativeSimulateMouseMove(20, 20)
    press(20, 20)
    expect(take()).toEqual(["popover"])
  })

  it("click a nested button and its card once each, from the inside out", () => {
    const fromChild: (boolean | undefined)[] = []
    root.render(
      <div
        style={{ width: 200, height: 100, backgroundColor: "#222222" }}
        onClick={(event) => {
          log.push("card")
          fromChild.push(event.fromChild)
        }}
      >
        <Button style={filled} onClick={note("button")} />
      </div>,
    )
    press(20, 20)
    expect(take()).toEqual(["button", "card"])
    press(20, 80)
    expect(take()).toEqual(["card"])
    // Pressed on the button and released beside it, as when a selection is dragged out of a dialog.
    root.renderer.nativeSimulateMouseDown(20, 20)
    root.renderer.nativeSimulateMouseUp(20, 80)
    expect(take()).toEqual(["card"])
    expect(fromChild).toEqual([true, undefined, true])
  })

  it.each([
    ["stopPropagation()", { onClick: (event: InteractiveEvent) => event.stopPropagation() }],
    ["stopPropagationEvents", { onClick: () => {}, stopPropagationEvents: ["click" as const] }],
    ["a disabled button", undefined],
  ])("keep a click stopped by %s from the card, which still gets the mouse-up", (_name, stops) => {
    root.render(
      <div
        style={{ width: 200, height: 100 }}
        onClick={note("card")}
        onMouseDown={note("down")}
        onMouseUp={note("up")}
      >
        {stops ? <div style={filled} {...stops} /> : <Button disabled style={filled} />}
      </div>,
    )
    press(20, 20)
    expect(take()).toEqual(["down", "up"])
    press(20, 80)
    expect(take().sort()).toEqual(["card", "down", "up"])
  })

  it("reach the wrapper once each while the child has the pointer, also outside of both", () => {
    root.render(
      <div style={{ width: 200, height: 200 }}>
        <div style={{ width: 100, height: 40 }} {...listeners}>
          <div style={filled} onMouseDown={note("child-down")} onMouseMove={note("child-move")} />
        </div>
      </div>,
    )
    root.renderer.nativeSimulateMouseMove(20, 20)
    take()
    root.renderer.nativeSimulateMouseDown(20, 20)
    root.renderer.nativeSimulateMouseMove(150, 150, 0)
    root.renderer.nativeSimulateMouseUp(150, 150)
    expect(take()).toEqual(["child-down", "down", "child-move", "move", "up"])
    root.renderer.nativeSimulateMouseMove(150, 150)
    expect(take()).toEqual(["leave"])
  })

  it("reach a rebuilt wrapper around a replayed subtree", () => {
    const Content = React.memo(() => (
      <div style={{ ...filled, display: "flex" }} onClick={note("content")}>
        {Array.from({ length: 12 }, (_, index) => (
          <div key={index} style={{ width: 8, height: 40, backgroundColor: "#112233" }} />
        ))}
      </div>
    ))
    const tree = (opacity: string) => (
      <div style={{ width: 300, height: 200 }}>
        <div style={{ width: 100, height: 60, borderWidth: 0, borderColor: opacity }} {...listeners}>
          <Content />
        </div>
      </div>
    )
    root.renderer.nativeSimulateMouseMove(250, 150)
    let replayed = 0
    for (const color of ["#000000", "#111111", "#222222", "#333333"]) {
      root.render(tree(color))
      root.renderer.flush()
      replayed = root.renderer.getPerfMetrics?.()?.replayedElements ?? 0
    }
    expect(replayed).toBeGreaterThanOrEqual(12)
    take()
    root.renderer.nativeSimulateMouseMove(20, 20)
    expect(take().sort()).toEqual(["enter", "move"])
    press(20, 20)
    expect(take().sort()).toEqual(["content", "down", "up"])
  })
})
