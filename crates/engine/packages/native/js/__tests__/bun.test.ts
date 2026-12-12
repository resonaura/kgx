import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { NATIVE_ADDON_LOADERS, embeddableLoader, kgxNativeBunPlugin, type BunPluginBuilder } from "../bun.js"

const loader = fileURLToPath(new URL("../../index.js", import.meta.url))

describe("kgxNativeBunPlugin", () => {
  it("matches this package's resolved loader when a workspace symlink is followed", () => {
    expect(NATIVE_ADDON_LOADERS.test(loader)).toBe(true)
  })
  it("matches the addon loaders in npm, pnpm and Windows layouts only", () => {
    for (const path of [
      "/app/node_modules/@kgx/native/index.js",
      "/app/node_modules/.pnpm/@kgx+native@1.0.0/node_modules/@kgx/native/index.js",
      "C:\\app\\node_modules\\@kgx\\native\\index.js",
      "/app/node_modules/koffi/src/koffi/src/static.js",
    ]) {
      expect(NATIVE_ADDON_LOADERS.test(path), path).toBe(true)
    }
    for (const path of [
      "/app/node_modules/@kgx/native/dist/host.js",
      "/app/node_modules/@kgx/native/index.cjs",
      "/app/src/index.js",
    ]) {
      expect(NATIVE_ADDON_LOADERS.test(path), path).toBe(false)
    }
  })

  it("hands Bun the generated loader with literal requires on the global require", async () => {
    const onLoad: Array<{ filter: RegExp; callback: (args: { path: string }) => Promise<{ contents: string; loader: "js" }> }> = []
    const builder: BunPluginBuilder = { onLoad: (options, callback) => onLoad.push({ filter: options.filter, callback }) }
    kgxNativeBunPlugin().setup(builder)
    expect(onLoad).toHaveLength(1)
    expect(onLoad[0]?.filter).toBe(NATIVE_ADDON_LOADERS)

    const result = await onLoad[0]!.callback({ path: loader })
    expect(result.loader).toBe("js")
    expect(result.contents).not.toContain("createRequire(import.meta.url)")
    expect(result.contents).toContain("require('@kgx/native-darwin-arm64')")
    expect(result.contents.length).toBeLessThan(readFileSync(loader, "utf8").length)
  })

  it("refuses a loader it does not recognise instead of shipping it unchanged", () => {
    expect(() => embeddableLoader("export default 1\n", "/x/index.js")).toThrow(
      "Unsupported native addon loader at /x/index.js",
    )
  })
})
