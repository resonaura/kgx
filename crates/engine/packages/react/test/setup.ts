/* SPDX-License-Identifier: Apache-2.0. */
import { afterEach } from "vitest"

// Fast Refresh installs its hook before importing the reconciler; do not preload it here.
afterEach(async () => {
  const { cleanupTestRoots } = await import("../src/testing.js")
  cleanupTestRoots()
})
