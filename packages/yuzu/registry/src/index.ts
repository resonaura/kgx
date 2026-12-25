/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

export * from './manifest/manifest.js';
export { parseToml, TomlError, type TomlValue } from './manifest/toml.js';
export { commandOf, inTerminal, localeKeys, parseEntry, type DesktopEntry } from './entry.js';
export { appInfoOf, isForeign, type Origin, type Program } from './program.js';
