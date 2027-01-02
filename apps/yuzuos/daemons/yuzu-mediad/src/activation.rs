// SPDX-License-Identifier: Apache-2.0
use anyhow::{ensure, Result};
use qrcodegen::{QrCode, QrCodeEcc};
use std::fmt::Write;

// Keep the activation code local. The image contains only the public verification URL.
pub fn qr(code: &str) -> Result<String> {
    ensure!(
        (4..=24).contains(&code.len())
            && code.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-'),
        "Invalid CUB code"
    );
    let url = format!("https://cub.best/activate?code={code}");
    let qr = QrCode::encode_text(&url, QrCodeEcc::Medium)?;
    let side = qr.size() + 8;
    let mut path = String::new();
    for y in 0..qr.size() {
        let mut x = 0;
        while x < qr.size() {
            if !qr.get_module(x, y) {
                x += 1;
                continue;
            }
            let start = x;
            while x < qr.size() && qr.get_module(x, y) {
                x += 1;
            }
            let width = x - start;
            write!(path, "M{} {}h{width}v1h-{width}z", start + 4, y + 4)?;
        }
    }
    Ok(format!(
        r#"<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 {side} {side}"><rect width="{side}" height="{side}" fill="white"/><path d="{path}"/></svg>"#,
        size = side * 6
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_render_device_codes() {
        let svg = qr("ABCD-1234").unwrap();
        assert!(svg.contains("<path"));
        assert!(!svg.contains("ABCD"));
        assert!(qr("code&redirect=other").is_err());
    }
}
