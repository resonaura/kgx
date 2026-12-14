/* SPDX-License-Identifier: Apache-2.0. */
// Exercise AppKit's actual close-button path, independently of the JavaScript handle.
import { createRequire } from "node:module"

type Call = (...args: unknown[]) => unknown
interface Koffi {
  load(path: string): { func(name: string, result: string, args: string[]): Call }
}
const koffi: Koffi = createRequire(
  new URL("../../../../../packages/platform/desktop/package.json", import.meta.url),
)("koffi")
const objc = koffi.load("/usr/lib/libobjc.A.dylib")
const getClass = objc.func("objc_getClass", "void *", ["str"])
const selector = objc.func("sel_registerName", "void *", ["str"])
const object = objc.func("objc_msgSend", "void *", ["void *", "void *"])
const objectAt = objc.func("objc_msgSend", "void *", ["void *", "void *", "long"])
const count = objc.func("objc_msgSend", "long", ["void *", "void *"])
const text = objc.func("objc_msgSend", "str", ["void *", "void *"])
const perform = objc.func("objc_msgSend", "void", ["void *", "void *", "void *"])
const message = (target: unknown, name: string) => object(target, selector(name))

export function closeNativeWindow(title: string): void {
  const app = message(getClass("NSApplication"), "sharedApplication")
  const windows = message(app, "windows")
  for (let index = 0; index < Number(count(windows, selector("count"))); index++) {
    const window = objectAt(windows, selector("objectAtIndex:"), index)
    const name = text(message(window, "title"), selector("UTF8String"))
    if (name === title) {
      perform(window, selector("performClose:"), null)
      return
    }
  }
  throw new Error(`AppKit has no window titled ${title}`)
}

// Validate and invoke a real AppKit menu item, including its enabled state.
export function nativeMenuItem(title: string): { enabled: boolean; invoke(): void } {
  const enabled = objc.func("objc_msgSend", "bool", ["void *", "void *"])
  const update = objc.func("objc_msgSend", "void", ["void *", "void *"])
  const invoke = objc.func("objc_msgSend", "void", ["void *", "void *", "long"])
  function search(menu: unknown): { enabled: boolean; invoke(): void } | undefined {
    if (!menu) return
    update(menu, selector("update"))
    for (let index = 0; index < Number(count(menu, selector("numberOfItems"))); index++) {
      const item = objectAt(menu, selector("itemAtIndex:"), index)
      const name = text(message(item, "title"), selector("UTF8String"))
      if (name === title)
        return {
          enabled: Boolean(enabled(item, selector("isEnabled"))),
          invoke: () => invoke(menu, selector("performActionForItemAtIndex:"), index),
        }
      const found = search(message(item, "submenu"))
      if (found) return found
    }
  }
  const app = message(getClass("NSApplication"), "sharedApplication")
  const item = search(message(app, "mainMenu"))
  if (!item) throw new Error(`AppKit has no menu item titled ${title}`)
  return item
}
