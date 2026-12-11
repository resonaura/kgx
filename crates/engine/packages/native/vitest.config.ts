import { defineConfig } from "vitest/config"

// Without its own config, Vitest takes the repository root's, whose include list skips this package.
export default defineConfig({
  test: {
    environment: "node",
    include: ["js/__tests__/**/*.test.ts"],
  },
})
