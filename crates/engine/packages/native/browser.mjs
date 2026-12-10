/** Browser entry for the wasm-bindgen KGX renderer. */
import init, { KazumiGXRenderer } from "./wasm/kazumigx-web.js"
await init({ module_or_path: new URL("./wasm/kazumigx-web_bg.wasm", import.meta.url) })

export { KazumiGXRenderer }

/** A browser canvas is never a terminal. */
export function isTerminal() {
  return false
}
