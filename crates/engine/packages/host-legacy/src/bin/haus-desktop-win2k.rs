/*
 * Haus — A thoughtful home.
 * Copyright © 2026 Andrii Vynohradov. All rights reserved.
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

#![cfg_attr(
    all(target_os = "windows", not(feature = "console")),
    windows_subsystem = "windows"
)]

fn main() {
    #[cfg(all(target_os = "windows", feature = "target-win2k"))]
    haus_desktop_legacy::win95_math::keep_alive();
    haus_desktop_legacy::diag::run_entrypoint();
}
