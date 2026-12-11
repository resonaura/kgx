/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use kgx::PlatformTextSystem as _;
use kgx_windows_legacy::fonts::{
    GdiPrivateFontGuard, LegacyTextSystem, normalize_font_families, write_private_temp_font,
};

#[test]
fn normalizes_gdi_font_families_by_dropping_vertical_aliases_and_duplicates() {
    let out = normalize_font_families([
        "@MS Gothic".to_string(),
        "Tahoma".to_string(),
        "  ".to_string(),
        "Arial".to_string(),
        "Tahoma".to_string(),
        "@SimSun".to_string(),
        "MS Sans Serif".to_string(),
    ]);
    assert_eq!(out, vec!["Arial", "MS Sans Serif", "Tahoma"]);
}

#[cfg(not(target_os = "windows"))]
#[test]
fn private_temp_font_file_is_created_with_bytes_and_deleted_on_drop() {
    let dir = std::env::temp_dir().join(format!("kgx-gdi-fonts-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let payload = b"\x00\x01\x00\x00test-font-bytes";
    let path = write_private_temp_font(payload, &dir).unwrap();
    assert_eq!(std::fs::read(&path).unwrap(), payload);

    {
        let _guard = GdiPrivateFontGuard::from_temp_file(path.clone());
        assert!(path.is_file());
    }
    assert!(!path.exists(), "temporary font file must be deleted on drop");
    let _ = std::fs::remove_dir_all(&dir);
}

#[test]
fn legacy_text_system_registers_and_enumerates_app_fonts() {
    let bytes = include_bytes!(
        "../../../../packages/react/src/__tests__/fixtures/kazumigx-test-square.ttf"
    );
    let ts = LegacyTextSystem::new(&kgx_cosmic_text::LegacyFontOptions {
        include_windows_fonts_dir: false,
        ..Default::default()
    });
    assert!(!ts.all_font_names().iter().any(|n| n == "KazumiGXTestSquare"));
    ts.add_fonts(vec![std::borrow::Cow::Borrowed(bytes)])
        .unwrap();
    assert!(ts.all_font_names().iter().any(|n| n == "KazumiGXTestSquare"));
}
