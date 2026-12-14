/* SPDX-License-Identifier: Apache-2.0. */
import { createElement } from "react"
import { openWindow, type KgxWindow } from "@kgx/react"
import type { PublicInstance } from "../src/types/host.ts"

async function wait(ready: () => boolean, description: string): Promise<void> {
  const deadline = Date.now() + 5000
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`Timed out: ${description}`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

function fixture(name: string) {
  const ids = { scroll: 0, list: 0, bound: 0 }
  const rows = (kind: string, count: number) =>
    Array.from({ length: count }, (_, index) =>
      createElement(
        "div",
        { key: index, style: { height: 40, flexShrink: 0 } },
        `${name} ${kind} ${index}`,
      ),
    )
  const view = () =>
    createElement(
      "div",
      { style: { display: "flex", flexDirection: "column" } },
      createElement(
        "div",
        {
          ref: (instance: PublicInstance | null) => {
            if (instance) ids.scroll = instance.id
          },
          style: {
            width: 300,
            height: 120,
            flexShrink: 0,
            overflowY: "scroll",
            scrollId: "shared",
          },
        },
        ...rows("scroll", 20),
      ),
      createElement(
        "virtual-list",
        {
          ref: (instance: PublicInstance | null) => {
            if (instance) ids.list = instance.id
          },
          estimatedItemHeight: 40,
          overdraw: 0,
          style: { width: 300, height: 120, flexShrink: 0 },
        },
        ...rows("list", 30),
      ),
      createElement("div", {
        ref: (instance: PublicInstance | null) => {
          if (instance) ids.bound = instance.id
        },
        style: {
          width: 20,
          height: 8,
          flexShrink: 0,
          backgroundColor: "#336699",
          scrollBind: {
            sourceId: "shared",
            metric: "offsetY",
            property: "width",
            inputRange: [0, 200],
            outputRange: [20, 220],
          },
        },
      }),
    )
  const handle = openWindow(view(), {
    title: `KGX scroll ${name}`,
    width: 340,
    height: 300,
    focus: false,
  })
  return { handle, ids, repaint: () => handle.render(view()) }
}

const offset = (handle: KgxWindow, id: number) => handle.renderer.getScrollOffset(id)?.[1]

export async function verifyScrollWindows(): Promise<void> {
  const one = fixture("one")
  const two = fixture("two")
  try {
    await wait(
      () =>
        one.handle.renderer.getScrollState("shared") !== null &&
        two.handle.renderer.getScrollState("shared") !== null,
      "both scroll ids published",
    )
    if (one.ids.scroll !== two.ids.scroll || one.ids.list !== two.ids.list)
      throw new Error("The regression needs overlapping host ids")
    // Make the other window paint last, then send commands to the first.
    two.handle.renderer.getWindowSize(true)
    one.handle.renderer.scrollTo(one.ids.scroll, 0, -80)
    await wait(() => offset(one.handle, one.ids.scroll) === -80, "first window scroll offset")
    if (offset(two.handle, two.ids.scroll) !== 0) throw new Error("scrollTo moved the other window")
    one.handle.renderer.scrollToItem(one.ids.list, 12, 0)
    two.handle.renderer.scrollToItem(two.ids.list, 5, 0)
    two.repaint()
    await wait(
      () =>
        one.handle.renderer.getListScrollTop(one.ids.list)?.[0] === 12 &&
        two.handle.renderer.getListScrollTop(two.ids.list)?.[0] === 5,
      "independent queued virtual-list scrolls",
    )
    if (two.handle.renderer.getListScrollTop(two.ids.list)?.[0] !== 5)
      throw new Error("A virtual-list queue crossed windows")
    if (!two.handle.renderer.scrollToId("shared", 0, -160))
      throw new Error("second scroll id missing")
    await wait(() => offset(two.handle, two.ids.scroll) === -160, "second window scroll by id")
    if (offset(one.handle, one.ids.scroll) !== -80)
      throw new Error("scrollToId moved the first window")
    one.repaint()
    two.repaint()
    await wait(
      () =>
        one.handle.renderer.getScrollState("shared")?.offsetY === -80 &&
        two.handle.renderer.getScrollState("shared")?.offsetY === -160,
      "isolated published scroll states",
    )
    await wait(() => {
      const left = one.handle.renderer.getElementBounds(one.ids.bound)?.width ?? 0
      const right = two.handle.renderer.getElementBounds(two.ids.bound)?.width ?? 0
      return Math.abs(left - 100) < 1 && Math.abs(right - 180) < 1
    }, "scroll bindings use their own window's source")
    if (
      two.handle.renderer.getScrollState("missing") !== null ||
      two.handle.renderer.scrollToId("missing", 0, -10)
    )
      throw new Error("A missing scroll id must not select a different source")
    one.handle.close()
    await one.handle.closed
    if (!two.handle.renderer.scrollToId("shared", 0, -200))
      throw new Error("Closing another window removed this window's scroll source")
    await wait(
      () => offset(two.handle, two.ids.scroll) === -200,
      "remaining window scroll after disposal of its neighbor",
    )
  } finally {
    one.handle.close()
    two.handle.close()
    await Promise.all([one.handle.closed, two.handle.closed])
  }
}
