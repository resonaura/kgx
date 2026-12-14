/* SPDX-License-Identifier: Apache-2.0. */
// The host entry retains native bootstrap, window management and host process utilities.
export * from "./portable.js"
export {
  createRenderer,
  enableAutomation,
  render,
  resetRender,
  startFrameLoop,
} from "./reconciler/renderer.js"
export { openWindow, openWindows } from "./reconciler/windows.js"
export type { KgxWindow, OpenWindowOptions } from "./reconciler/windows.js"
export {
  applyMacCpuThrottleFromEnv,
  MAC_CPU_THROTTLES,
  readMacCpuThrottle,
} from "./cpu-throttle.js"
export type { MacCpuThrottle } from "./cpu-throttle.js"
export { collectGarbageWhenIdle } from "./idle-gc.js"
export type { IdleGcOptions } from "./idle-gc.js"
export { KazumiGXRenderer, isTerminal } from "@kgx/native"
export type { FrameLoop, RenderOptions } from "./reconciler/renderer.js"
