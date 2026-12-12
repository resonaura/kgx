import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

/** The part of Bun's plugin builder this plugin uses; keeps Bun's types out of the package. */
export interface BunPluginBuilder {
  onLoad(
    options: { filter: RegExp },
    callback: (args: { path: string }) => Promise<{ contents: string; loader: "js" }>,
  ): unknown
}

export interface BunPlugin {
  name: string
  setup(builder: BunPluginBuilder): void
}

const ownLoader = fileURLToPath(new URL("../index.js", import.meta.url))
const ownPattern = ownLoader.split(/[\\/]/)
  .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
  .join("[\\\\/]")
/** Native loaders in installed packages and this package's resolved workspace location. */
export const NATIVE_ADDON_LOADERS = new RegExp(
  String.raw`[\\/]node_modules[\\/]@kgx[\\/]native[\\/]index\.js$|[\\/]node_modules[\\/]koffi[\\/]src[\\/]koffi[\\/]src[\\/]static\.js$|^${ownPattern}$`,
)

const LOCAL_REQUIRE =
  /^import \{ createRequire \} from [^\n]+\nconst require = createRequire\(import\.meta\.url\);?\r?\n/m

/**
 * Drops the loader's local `createRequire`, so the global `require` is used. Bun embeds a native
 * addon in a `--compile` executable only when it sees a literal `require()` it owns.
 */
export function embeddableLoader(source: string, path: string): string {
  const contents = source.replace(LOCAL_REQUIRE, "")
  if (contents === source) throw new Error(`Unsupported native addon loader at ${path}`)
  return contents
}

/**
 * Bun build plugin that embeds the KazumiGX engine (and Koffi) into a single executable:
 *
 *   await Bun.build({ entrypoints: ["src/main.tsx"], compile: { outfile: "dist/app" },
 *     plugins: [kgxNativeBunPlugin()] })
 */
export function kgxNativeBunPlugin(): BunPlugin {
  return {
    name: "kgx-native-embed",
    setup(builder) {
      builder.onLoad({ filter: NATIVE_ADDON_LOADERS }, async ({ path }) => ({
        contents: embeddableLoader(await readFile(path, "utf8"), path),
        loader: "js",
      }))
    },
  }
}
