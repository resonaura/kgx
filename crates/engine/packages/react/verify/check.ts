/* SPDX-License-Identifier: Apache-2.0. */
// AppKit may terminate the process without running Node's exit handlers. Observe the
// child's exit externally so an early native exit cannot masquerade as a passing probe.
import { spawn } from "node:child_process"
import { fileURLToPath } from "node:url"

if (process.platform !== "darwin") {
  console.log("check:windows runs on macOS only; NOT VERIFIED on this system.")
  process.exit(0)
}

const child = spawn(process.execPath, [fileURLToPath(new URL("./windows.ts", import.meta.url))], {
  stdio: ["ignore", "pipe", "pipe"],
})
let output = ""
let timedOut = false
child.stdout.setEncoding("utf8")
child.stdout.on("data", (chunk: string) => {
  output += chunk
  process.stdout.write(chunk)
})
child.stderr.setEncoding("utf8")
child.stderr.on("data", (chunk: string) => {
  output += chunk
  process.stderr.write(chunk)
})
const deadline = setTimeout(() => {
  timedOut = true
  child.kill("SIGKILL")
}, 30_000)
child.on("error", (error) => {
  clearTimeout(deadline)
  console.error(error)
  process.exitCode = 1
})
child.on("close", (code, signal) => {
  clearTimeout(deadline)
  const passed =
    !timedOut &&
    code === 0 &&
    output.includes("PASS final window owners notified and React cleanup completed") &&
    !output.includes("FAIL ") &&
    !output.includes(" ERR ")
  console.log(`${passed ? "PASS" : "FAIL"} the application ended with its last window`)
  if (!passed) console.error({ code, signal, timedOut })
  process.exitCode = passed ? 0 : 1
})
