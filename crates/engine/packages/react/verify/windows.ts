/* SPDX-License-Identifier: Apache-2.0. */
// Several real windows in one process (K9.10a): `pnpm --filter @kgx/react check:windows`.
// Opens three engine windows, closes one from code while the others keep drawing, then
// closes the rest and expects the application to end.
import { createElement, useEffect } from "react"
import { openWindow, openWindows, type KgxWindow } from "@kgx/react"

if (process.platform !== "darwin") {
  console.log("check:windows runs on macOS only; NOT VERIFIED on this system.")
  process.exit(0)
}

const results: Array<{ name: string; ok: boolean; detail?: string }> = []
async function check(name: string, run: () => void | Promise<void>): Promise<void> {
  try {
    await run()
    results.push({ name, ok: true })
  } catch (error) {
    results.push({
      name,
      ok: false,
      detail: error instanceof Error ? error.message : String(error),
    })
  }
}

async function wait(ready: () => boolean, what: string, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`${what} did not happen within ${ms} ms`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

const disposed = new Set<string>()
function Label({ text }: { text: string }) {
  useEffect(
    () => () => {
      disposed.add(text)
    },
    [text],
  )
  return createElement("div", { testId: "label", style: { padding: 16, fontSize: 18 } }, text)
}
const label = (text: string) => createElement(Label, { text })
const painted = (window: KgxWindow) => window.renderer.getPaintedText()
const shows = (window: KgxWindow, text: string) => {
  const strings = painted(window)
  return strings.length === 1 && strings[0] === text
}

let keeper: KgxWindow | undefined
await check("an empty macOS application keeps running until a window reopens", async () => {
  const initial = openWindow(label("Keep running"), {
    title: "KGX keep-running",
    width: 320,
    height: 160,
    focus: false,
  })
  keeper = initial
  let closeCount = 0
  initial.onClose(() => closeCount++)
  await wait(() => shows(initial, "Keep running"), "Painting before the empty interval")
  initial.renderer.setKeepRunning(true)
  const { closeNativeWindow } = await import("./macos.ts")
  closeNativeWindow("KGX keep-running")
  await initial.closed
  // Let the shared frame pump process several turns with no native windows.
  await new Promise((resolve) => setTimeout(resolve, 150))
  if (!initial.renderer.tick())
    throw new Error("The empty application stopped despite keep-running")
  if (openWindows().length !== 0 || initial.open || initial.renderer.isWindowOpen())
    throw new Error("The first window did not close before reopening")
  if (closeCount !== 1 || !disposed.has("Keep running"))
    throw new Error("The final empty-app window did not settle its owner and effects")
})

const windows = ["One", "Two", "Three"].map((name, index) =>
  openWindow(label(`Window ${name}`), {
    title: `KGX window ${name}`,
    width: 320 + index * 40,
    height: 160,
    focus: false,
  }),
)
// The newly opened windows must now use the default last-window shutdown policy.
keeper?.renderer.setKeepRunning(false)
const [one, two, three] = windows as [KgxWindow, KgxWindow, KgxWindow]
const closedOnce: string[] = []
one.onClose(() => closedOnce.push("one"))
two.onClose(() => closedOnce.push("two"))
three.onClose(() => closedOnce.push("three"))

await check("three windows open in one process and each draws its own tree", async () => {
  if (openWindows().length !== 3) throw new Error(`${openWindows().length} windows listed`)
  await wait(
    () =>
      windows.every((window, index) => shows(window, `Window ${["One", "Two", "Three"][index]}`)),
    "Painting every window",
  )
  if (!windows.every((window) => window.renderer.isWindowOpen?.() === true))
    throw new Error("A window reports it is not open")
})

await check("closing one window from code leaves the others open and drawing", async () => {
  two.close()
  await wait(() => !two.open, "Closing window two")
  await two.closed
  if (two.open || two.renderer.isWindowOpen?.() !== false)
    throw new Error("Window two is still open")
  if (two.renderer.closeWindow?.() !== false) throw new Error("A second close reported success")
  if (!disposed.has("Window Two")) throw new Error("The closed window did not run effect cleanup")
  if (!one.open || !three.open) throw new Error("Another window closed with it")
  one.render(label("Window One again"))
  three.render(label("Window Three again"))
  await wait(
    () => shows(one, "Window One again") && shows(three, "Window Three again"),
    "Repainting the remaining windows",
  )
  if (openWindows().length !== 2) throw new Error(`${openWindows().length} windows listed`)
  if (closedOnce.join() !== "two") throw new Error(`Close listeners: ${closedOnce.join()}`)
})

await check("a window opened after another closed joins the same application", async () => {
  const four = openWindow(label("Window Four"), {
    title: "KGX window Four",
    width: 320,
    height: 160,
    focus: false,
  })
  await wait(() => shows(four, "Window Four"), "Painting the new window")
  // AppKit performs the close-button path, without calling the JavaScript handle.
  const { closeNativeWindow } = await import("./macos.ts")
  closeNativeWindow("KGX window Four")
  await wait(() => !four.open, "Closing from AppKit")
  await four.closed
  if (!disposed.has("Window Four")) throw new Error("The native close did not unmount React")
  if (!one.open || !three.open) throw new Error("Closing the new window closed others")
})

await check(
  "scroll handles, virtual-list queues and scroll ids belong to their windows",
  async () => {
    const { verifyScrollWindows } = await import("./scroll.ts")
    await verifyScrollWindows()
  },
)

await check("paint replay, selection, links and highlights belong to their windows", async () => {
  const { verifyPaintWindows } = await import("./paint.ts")
  await verifyPaintWindows()
})

await check("window shortcuts work without a focused host element", async () => {
  const target = openWindow(label("Unfocused shortcut"), {
    title: "KGX shortcut target",
    width: 320,
    height: 160,
    focus: false,
  })
  try {
    await wait(() => shows(target, "Unfocused shortcut"), "Painting the shortcut target")
    if (target.renderer.getFocusedElementId() !== null)
      throw new Error("The shortcut fixture unexpectedly focused a host element")
    target.renderer.simulateKeyDown("cmd-w")
    await wait(() => !target.open, "Closing the shortcut target")
    await target.closed
    if (!one.open || !three.open) throw new Error("The shortcut closed another window")
  } finally {
    target.close()
    await target.closed
  }
})

await check("AppKit window menus work without a focused host element", async () => {
  const target = openWindow(label("Unfocused menu"), {
    title: "KGX menu target",
    width: 320,
    height: 160,
    focus: false,
  })
  try {
    await wait(() => shows(target, "Unfocused menu"), "Painting the menu target")
    target.focus()
    await wait(() => target.renderer.isWindowActive(), "Activating the menu target")
    if (target.renderer.getFocusedElementId() !== null)
      throw new Error("The menu fixture unexpectedly focused a host element")
    const { nativeMenuItem } = await import("./macos.ts")
    for (let frame = 0; frame < 3; frame++) {
      target.renderer.getWindowSize(true)
      one.renderer.getWindowSize(true)
      for (const name of ["Close Window", "Minimize", "Zoom"])
        if (!nativeMenuItem(name).enabled) throw new Error(`${name} menu item is disabled`)
    }
    nativeMenuItem("Close Window").invoke()
    await wait(() => !target.open, "Closing the menu target")
    await target.closed
    if (!one.open || !three.open) throw new Error("The menu closed another window")
  } finally {
    target.close()
    await target.closed
  }
})

const failed = results.filter((result) => !result.ok)
for (const result of results)
  console.log(
    `${result.ok ? "PASS" : "FAIL"} ${result.name}${result.detail ? `: ${result.detail}` : ""}`,
  )

// The parent checks both the completed assertions and the process exiting successfully.
process.exitCode = failed.length === 0 ? 0 : 1
console.log("READY closing the last windows")
one.close()
const { closeNativeWindow } = await import("./macos.ts")
closeNativeWindow("KGX window Three")
await Promise.all([one.closed, three.closed])
if (closedOnce.slice().sort().join() !== "one,three,two")
  throw new Error("Final close listeners missing")
if (!disposed.has("Window One again") || !disposed.has("Window Three again"))
  throw new Error("Final windows did not run React cleanup")
console.log("PASS final window owners notified and React cleanup completed")
