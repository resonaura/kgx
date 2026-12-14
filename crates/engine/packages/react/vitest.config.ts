import { defineConfig } from "vitest/config"

// Without its own config, Vitest takes the repository root's, whose include list skips this package.
export default defineConfig({
  test: {
    environment: "node",
    setupFiles: ["test/setup.ts"],
    include: ["src/__tests__/**/*.test.{ts,tsx}"],
    // Each file drives the native engine and its frame loop; in parallel they starve each other.
    fileParallelism: false,
  },
})
