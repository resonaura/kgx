/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

interface RuntimeProcess {
  readonly platform?: string;
  readonly versions?: Readonly<Record<string, string | undefined>>;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/**
 * Centralized feature detection distinguishing the real native YuzuOS Linux runtime from the
 * standalone Browser Testbench.
 *
 * On native YuzuOS Linux, apps and shell services ALWAYS bind to the live system daemons
 * (`yuzu-apple-authd`, `yuzu-continuityd`, `yuzu-msgd`, `yuzu-findd`) and never silently fall
 * back to mock providers.
 */
export function isNativeYuzuRuntime(): boolean {
  const proc = (globalThis as { readonly process?: RuntimeProcess }).process;
  if (!proc?.versions) return false;
  const hasNativeEngine =
    typeof proc.versions.node === 'string' || typeof proc.versions.bun === 'string';
  if (!hasNativeEngine) return false;
  const hasDomWindow =
    typeof globalThis.window !== 'undefined' && typeof globalThis.document !== 'undefined';
  if (hasDomWindow && !proc.env?.YUZU_SYSTEM && !proc.env?.YUZU_NATIVE_RUNTIME) {
    return false;
  }
  return proc.platform === 'linux' || proc.env?.YUZU_NATIVE_RUNTIME === '1';
}
