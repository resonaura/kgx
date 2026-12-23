/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { AdaptiveContainer, type AdaptiveContainerProps } from './container.js';
export { AdaptiveScope, type AdaptiveScopeProps } from './scope.js';
export { useAdaptive, useAdaptiveValue, useBreakpoint, useWindowAdaptive } from './context.js';
export { AdaptiveStore, type AdaptiveFacts, type AdaptiveSource } from './store.js';
export { BROWSER_ADAPTIVE_SOURCE, BrowserAdaptiveSource } from './browser.js';
export { AdaptiveRow, useColumns, useNarrow, type AdaptiveRowProps } from './layout.js';
export { SafeAreaTaken, type SafeAreaEdge } from './safe-area.js';
