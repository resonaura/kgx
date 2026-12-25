/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

import { expect, it } from "vitest"
import { createTestRoot, hasNativeTestRenderer } from "../../testing.js"

it.skipIf(!hasNativeTestRenderer)("a ratio changes no size that was asked for", () => {
  const root = createTestRoot({ width: 400, height: 600 })
  root.render(
    <div style={{ display: "flex", flexDirection: "column", width: 167 }}>
      <div testId="free" style={{ width: "100%", aspectRatio: 2 }} />
      <div testId="least" style={{ width: "100%", aspectRatio: 2, minHeight: 124 }} />
      <div testId="tall" style={{ height: 100, aspectRatio: 0.5, minWidth: 80, flexShrink: 0 }} />
      <div testId="grown" style={{ width: 90, minWidth: 120, aspectRatio: 2, minHeight: 70 }} />
    </div>,
  )
  root.renderer.flush()
  const size = (name: string) => {
    const element = root.renderer.findByTestId(name)
    const bounds = element && root.renderer.getElementBounds(element.id)
    return bounds && [bounds.width, bounds.height]
  }
  expect(size("free")).toEqual([167, 83.5])
  expect(size("least")).toEqual([167, 124])
  expect(size("tall")?.[1]).toBe(100)
  expect(size("grown")).toEqual([120, 70])
  root.unmount()
})
