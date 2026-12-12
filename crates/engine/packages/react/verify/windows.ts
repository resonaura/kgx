/* SPDX-License-Identifier: Apache-2.0. */
// Several real windows in one process (K9.10a): `pnpm --filter @kgx/react check:windows`.
// Opens three engine windows, closes one from code while the others keep drawing, then
// closes the rest and expects the application to end.
import { createElement } from "react"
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
    results.push({ name, ok: false, detail: error instanceof Error ? error.message : String(error) })
  }
}

async function wait(ready: () => boolean, what: string, ms = 5000): Promise<void> {
  const deadline = Date.now() + ms
  while (!ready()) {
    if (Date.now() > deadline) throw new Error(`${what} did not happen within ${ms} ms`)
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

const label = (text: string) =>
  createElement("div", { style: { padding: 16, fontSize: 18 } }, text)
const painted = (window: KgxWindow) => window.renderer.getPaintedText?.() ?? []

const windows = ["One", "Two", "Three"].map((name, index) =>
  openWindow(label(`Window ${name}`), {
    title: `KGX window ${name}`,
    width: 320 + index * 40,
    height: 160,
    focus: false,
  }),
)
const [one, two, three] = windows as [KgxWindow, KgxWindow, KgxWindow]
const closedOnce: string[] = []
one.onClose(() => closedOnce.push("one"))
two.onClose(() => closedOnce.push("two"))
three.onClose(() => closedOnce.push("three"))

await check("three windows open in one process and each draws its own tree", async () => {
  if (openWindows().length !== 3) throw new Error(`${openWindows().length} windows listed`)
  await wait(
    () => windows.every((window, index) => painted(window).includes(`Window ${["One", "Two", "Three"][index]}`)),
    "Painting every window",
  )
  if (!windows.every((window) => window.renderer.isWindowOpen?.() === true))
    throw new Error("A window reports it is not open")
})

await check("closing one window from code leaves the others open and drawing", async () => {
  two.close()
  await two.closed
  if (two.open || two.renderer.isWindowOpen?.() !== false) throw new Error("Window two is still open")
  if (two.renderer.closeWindow?.() !== false) throw new Error("A second close reported success")
  if (!one.open || !three.open) throw new Error("Another window closed with it")
  one.render(label("Window One again"))
  three.render(label("Window Three again"))
  await wait(
    () => painted(one).includes("Window One again") && painted(three).includes("Window Three again"),
    "Repainting the remaining windows",
  )
  if (openWindows().length !== 2) throw new Error(`${openWindows().length} windows listed`)
  if (closedOnce.join() !== "two") throw new Error(`Close listeners: ${closedOnce.join()}`)
})

await check("a window opened after another closed joins the same application", async () => {
  const four = openWindow(label("Window Four"), { title: "KGX window Four", width: 320, height: 160, focus: false })
  await wait(() => painted(four).includes("Window Four"), "Painting the new window")
  four.close()
  await four.closed
  if (!one.open || !three.open) throw new Error("Closing the new window closed others")
})

const failed = results.filter((result) => !result.ok)
for (const result of results)
  console.log(`${result.ok ? "PASS" : "FAIL"} ${result.name}${result.detail ? `: ${result.detail}` : ""}`)

// The application quits with its last window, ending the frame pump and the process.
const ended = setTimeout(() => {
  console.log("FAIL the application ended with its last window: still running after 5 s")
  process.exit(1)
}, 5000)
ended.unref()
process.on("exit", (code) => {
  if (code === 0 && failed.length === 0) console.log("PASS the application ended with its last window")
})
process.exitCode = failed.length === 0 ? 0 : 1
one.close()
three.close()
