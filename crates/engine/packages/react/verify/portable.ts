/* SPDX-License-Identifier: Apache-2.0. */
// Build the public renderer-injected entry and load it without Node or WASM facilities.
import { execFileSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { createContext, Script } from "node:vm"

const directory = mkdtempSync(join(tmpdir(), "kgx-portable-"))
let passed = false
try {
  const entry = fileURLToPath(new URL("./portable/entry.ts", import.meta.url))
  const output = join(directory, "bundle.js")
  execFileSync(
    "bun",
    [
      "build",
      entry,
      "--target",
      "browser",
      "--format",
      "iife",
      "--conditions",
      "kgx-vm",
      "--outfile",
      output,
    ],
    {
      timeout: 30_000,
      encoding: "utf8",
    },
  )
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    process: undefined,
    Buffer: undefined,
    require: undefined,
    WebAssembly: undefined,
    TextEncoder: undefined,
    TextDecoder: undefined,
    fetch: undefined,
    URL: undefined,
  }
  new Script(readFileSync(output, "utf8"), { filename: output }).runInContext(
    createContext(sandbox),
    {
      timeout: 5000,
    },
  )
  const api: unknown = Reflect.get(sandbox, "KazumiGXPortable")
  if (typeof api !== "object" || api === null) throw new Error("The portable entry did not load")
  for (const name of ["createRoot", "flushSync", "MotionValue", "Select", "Dialog", "Tooltip"])
    if (typeof Reflect.get(api, name) !== "function") throw new Error(`Missing portable ${name}`)
  for (const name of ["KazumiGXRenderer", "render", "openWindow", "applyMacCpuThrottleFromEnv"])
    if (name in api) throw new Error(`Host-only export leaked into the portable entry: ${name}`)
  passed = true
  console.log("PASS portable React surfaces load without Node, TextEncoder or WebAssembly")
} finally {
  if (passed) rmSync(directory, { recursive: true, force: true })
  else console.error(`Portable bundle evidence retained at ${directory}`)
}
