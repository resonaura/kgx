/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

//! Fixtures the visual test renderer installs in its app.

/// Same SVG the JS img tests write to disk. VisualTestAppContext starts with
/// a 404 FakeHttpClient, and a real ReqwestClient would leave the KGX
/// test dispatcher parked while Tokio fetches. This answers every request
/// immediately so `<img src="https://…">` exercises KGX's URI loader.
const TEST_IMAGE_SVG: &str = concat!(
    r##"<svg xmlns="http://www.w3.org/2000/svg" width="240" height="140" viewBox="0 0 240 140">"##,
    r##"<rect x="0" y="0" width="240" height="140" fill="#1e2d59"/>"##,
    r##"<rect x="16" y="16" width="208" height="108" rx="14" fill="#5ca9ff"/>"##,
    r##"<circle cx="68" cy="70" r="24" fill="#ffd166"/>"##,
    r##"<rect x="112" y="50" width="88" height="14" rx="7" fill="#20304f"/>"##,
    r##"<rect x="112" y="74" width="70" height="12" rx="6" fill="#2a3c61"/>"##,
    "</svg>",
);

pub(super) fn install_test_image_http_client(cx: &mut kgx::App) {
    let body = TEST_IMAGE_SVG.as_bytes().to_vec();
    let client = kgx::http_client::FakeHttpClient::create(move |_req| {
        let body = body.clone();
        async move {
            Ok(kgx::http_client::Response::builder()
                .status(200)
                .header("content-type", "image/svg+xml")
                .body(body.into())
                .unwrap())
        }
    });
    cx.set_http_client(client);
}
