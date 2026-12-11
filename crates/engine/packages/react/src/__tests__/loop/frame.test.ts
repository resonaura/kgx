/// Frame loop tests: startFrameLoop's scheduling, and the native display-link wakes that drive it.

import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"
import { describe, it, expect } from "vitest"
import { startFrameLoop } from "../../reconciler/renderer.js"
import { isCI } from "../test-utils.js"

describe("frame loop", () => {
  // focus: false opens the window behind the active app. macOS stops the display link of a covered
  // (occluded) window, by design (the fallback test below covers that), so on a developer's Mac
  // this test can only run when nothing covers the window. CI runners have nothing to cover it.
  it.skipIf(process.platform !== "darwin")(
    "drives the frame loop from real display-link wakes without blocking I/O",
    (ctx) => {
      const script = [
        'import { readFile } from "node:fs/promises"',
        'import { KazumiGXRenderer } from "@kgx/native"',
        'import { startFrameLoop } from "@kgx/native/runtime"',
        "const renderer = new KazumiGXRenderer(() => {})",
        "renderer.init({ focus: false })",
        "let wakes = 0",
        "let finish",
        "const frames = new Promise((resolve) => {",
        "  finish = resolve",
        "})",
        "const loop = startFrameLoop({",
        "  requiresTick: () => renderer.requiresTick(),",
        "  tick: () => renderer.tick(),",
        "  setFrameWakeCallback: (callback) => renderer.setFrameWakeCallback(callback && (() => {",
        "    callback()",
        "    if (++wakes === 3) finish()",
        "  })),",
        "})",
        "const deadline = setTimeout(() => finish(), 2_000)",
        "await Promise.all([frames, readFile('package.json')])",
        "clearTimeout(deadline)",
        "loop.stop()",
        "console.log(JSON.stringify({ wakes }))",
        "process.exit(0)",
      ].join("\n")
      for (const command of ["bun", "node"]) {
        const result = spawnSync(command, ["--input-type=module", "-e", script], {
          encoding: "utf8",
          timeout: 5_000,
        })
        expect(result.status, result.stderr || result.error?.message).toBe(0)
        const { wakes } = JSON.parse(result.stdout.trim())
        ctx.skip(wakes === 0 && !isCI, "the window opened covered, so macOS sent no display-link wakes")
        expect(wakes).toBe(3)
      }
    },
    15_000,
  )

  it.skipIf(process.platform !== "darwin")(
    "uses the occluded-window fallback and keeps replacement loops registered",
    () => {
      const script = [
        'import { KazumiGXRenderer } from "@kgx/native"',
        'import { startFrameLoop } from "@kgx/native/runtime"',
        "const renderer = new KazumiGXRenderer(() => {})",
        "renderer.init({ focus: false, show: false })",
        "let clears = 0",
        "let ticks = 0",
        "let nextTick",
        "const host = {",
        "  requiresTick: () => renderer.requiresTick(),",
        "  tick: () => {",
        "    const running = renderer.tick()",
        "    ticks++",
        "    nextTick?.()",
        "    return running",
        "  },",
        "  setFrameWakeCallback: (callback) => {",
        "    if (callback === null) clears++",
        "    return renderer.setFrameWakeCallback(callback)",
        "  },",
        "}",
        "const started = performance.now()",
        "const first = startFrameLoop(host)",
        "await new Promise((resolve) => { nextTick = resolve })",
        "first.stop()",
        "nextTick = undefined",
        "const second = startFrameLoop(host)",
        "first.stop()",
        "await new Promise((resolve) => { nextTick = resolve })",
        "second.stop()",
        "console.log(JSON.stringify({ ticks, clears, elapsedMs: performance.now() - started }))",
        "process.exit(0)",
      ].join("\n")
      const result = spawnSync("bun", ["-e", script], {
        encoding: "utf8",
        timeout: 5_000,
      })
      expect(result.status, result.stderr || result.error?.message).toBe(0)
      const { ticks, clears, elapsedMs } = JSON.parse(result.stdout.trim())
      expect({ ticks, clears }).toEqual({ ticks: 4, clears: 2 })
      expect(elapsedMs).toBeGreaterThanOrEqual(180)
    },
  )

  it.skipIf(process.platform !== "darwin")(
    "returns control to JavaScript while AppKit is idle",
    () => {
      const script = [
        'import { KazumiGXRenderer } from "@kgx/native"',
        "const renderer = new KazumiGXRenderer(() => {})",
        "renderer.init({ focus: false })",
        "renderer.tick()",
        "const startedAt = performance.now()",
        "for (let index = 0; index < 30; index += 1) renderer.tick()",
        "console.log(performance.now() - startedAt)",
        "process.exit(0)",
      ].join("\n")
      const result = spawnSync(
        process.execPath,
        ["-e", script],
        { encoding: "utf8", timeout: 3_000 },
      )

      expect(result.status, result.stderr || result.error?.message).toBe(0)
      const elapsedMs = Number(result.stdout.trim())
      expect(elapsedMs).not.toBeNaN()
      expect(elapsedMs).toBeLessThan(200)
    },
  )

  it("does not tick when the native platform owns its event loop", () => {
    let ticks = 0
    const loop = startFrameLoop({
      requiresTick: () => false,
      tick: () => {
        ticks += 1
      },
    })

    expect(ticks).toBe(0)
    loop.stop()
  })

  it("schedules the next tick immediately after a long tick", async () => {
    let ticks = 0
    const loop = startFrameLoop(
      {
        requiresTick: () => true,
        tick: () => {
          ticks += 1
          if (ticks === 1) {
            const start = Date.now()
            while (Date.now() - start < 25) {}
          }
        },
      },
      { frameMs: 20 },
    )
    await new Promise((resolve) => setTimeout(resolve, 8))
    loop.stop()
    expect(ticks).toBeGreaterThanOrEqual(2)
  })

  it("still waits after a short tick", async () => {
    let ticks = 0
    const loop = startFrameLoop(
      {
        requiresTick: () => true,
        tick: () => {
          ticks += 1
        },
      },
      { frameMs: 40 },
    )
    await new Promise((resolve) => setTimeout(resolve, 15))
    loop.stop()
    expect(ticks).toBe(1)
  })

  it("stops and reports termination when tick returns false", async () => {
    let ticks = 0
    let terminated = 0
    const loop = startFrameLoop(
      {
        requiresTick: () => true,
        tick: () => {
          ticks += 1
          return false
        },
      },
      {
        frameMs: 5,
        onTerminated: () => {
          terminated += 1
        },
      },
    )
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(ticks).toBe(1)
    expect(terminated).toBe(1)
    loop.stop()
  })

  it("keeps ticking until a later false, then exits once", async () => {
    let ticks = 0
    let terminated = 0
    await new Promise<void>((resolve) => startFrameLoop(
      {
        requiresTick: () => true,
        tick: () => {
          ticks += 1
          return ticks < 3
        },
      },
      {
        frameMs: 5,
        onTerminated: () => {
          terminated += 1
          resolve()
        },
      },
    ))
    expect(ticks).toBe(3)
    expect(terminated).toBe(1)
  })

  it("keeps pumping after tick throws", async () => {
    let ticks = 0
    let terminated = 0
    const loop = startFrameLoop(
      {
        requiresTick: () => true,
        tick: () => {
          ticks += 1
          if (ticks === 1) throw new Error("frame boom")
          return true
        },
      },
      {
        frameMs: 5,
        onTerminated: () => {
          terminated += 1
        },
      },
    )
    await new Promise((resolve) => setTimeout(resolve, 25))
    loop.stop()
    expect(ticks).toBeGreaterThanOrEqual(2)
    expect(terminated).toBe(0)
  })

  it("keeps the process alive after an uncaught exception", () => {
    const rendererPath = fileURLToPath(
      new URL("../../reconciler/renderer.ts", import.meta.url),
    )
    const script = [
      `import { installRuntimeErrorHandlers, startFrameLoop } from ${JSON.stringify(rendererPath)}`,
      "installRuntimeErrorHandlers()",
      "let ticks = 0",
      "startFrameLoop({",
      "  requiresTick: () => true,",
      "  tick: () => { ticks += 1; return true },",
      "}, { frameMs: 5 })",
      "setTimeout(() => { throw new Error('boom') }, 10)",
      "setTimeout(() => {",
      "  console.log(`SURVIVED ${ticks}`)",
      "  process.exit(0)",
      "}, 40)",
    ].join("\n")
    const result = spawnSync("bun", ["-e", script], {
      encoding: "utf8",
      timeout: 3_000,
    })
    expect(result.status, result.stderr || result.error?.message).toBe(0)
    expect(result.stdout).toMatch(/SURVIVED [1-9]/)
  })
})
