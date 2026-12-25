/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export { createSearch, type SearchOptions } from './engine.js';
export { openHabits, type Habits } from './habits.js';
export { bundles, type BundlesOptions, type SearchingProgram } from './providers/bundles.js';
export { isSafe } from './assistant.js';
export type { AssistantSetup, FoundFile, FoundNote, Rates, SearchHost } from './host.js';
export { openRates, type RatesOptions } from './rates.js';
export type { Found, SearchProvider } from './provider.js';
export { ownProviders } from './all.js';
export { walk, type WalkDisk, type WalkEntry } from './files/walk.js';
