// SPDX-License-Identifier: Apache-2.0
// Application-owned font selection adapted from zed-industries/zed#63493.

use kgx::PlatformTextSystem;
use std::{borrow::Cow, sync::Arc};

static BUNDLED_FONTS: &[&[u8]] = &[
    include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Regular.ttf"),
    include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-Italic.ttf"),
    include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-SemiBold.ttf"),
    include_bytes!("../../../assets/fonts/ibm-plex-sans/IBMPlexSans-SemiBoldItalic.ttf"),
    include_bytes!("../../../assets/fonts/lilex/Lilex-Regular.ttf"),
    include_bytes!("../../../assets/fonts/lilex/Lilex-Bold.ttf"),
    include_bytes!("../../../assets/fonts/lilex/Lilex-Italic.ttf"),
    include_bytes!("../../../assets/fonts/lilex/Lilex-BoldItalic.ttf"),
];

// Compatibility defaults for the existing WebPlatform constructors only.
pub(crate) fn bundled_text_system() -> Arc<dyn PlatformTextSystem> {
    let text_system = kgx_wgpu::CosmicTextSystem::new_without_system_fonts("IBM Plex Sans");
    let fonts: Vec<Cow<'static, [u8]>> = BUNDLED_FONTS
        .iter()
        .map(|bytes| Cow::Borrowed(*bytes))
        .collect();
    kgx::register_svg_fonts(&fonts);
    if let Err(error) = text_system.add_fonts(fonts) {
        log::error!("failed to load bundled fonts: {error:#}");
    }
    Arc::new(text_system)
}
