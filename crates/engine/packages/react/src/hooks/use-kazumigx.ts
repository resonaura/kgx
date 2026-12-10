import { useContext, createContext } from "react"
import type { NativeRenderer } from "../types/host.js"

export interface KazumiGXContextValue {
  renderer: NativeRenderer | null
}

export const KazumiGXContext = createContext<KazumiGXContextValue>({
  renderer: null,
})

/**
 * Access the KazumiGX renderer from within a component
 */
export function useKazumiGX(): KazumiGXContextValue {
  return useContext(KazumiGXContext)
}

/**
 * Access the KazumiGX renderer, throwing if not available
 */
export function useKazumiGXRequired(): NativeRenderer {
  const { renderer } = useKazumiGX()
  if (!renderer) {
    throw new Error("useKazumiGXRequired must be used within a KazumiGXProvider")
  }
  return renderer
}
