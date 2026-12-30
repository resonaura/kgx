// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Heavy multi-window load, resize-configure coalescing, metadata churn suppression, and
//! opaque-region tests against live Wayland clients.

use crate::support::Client;
use crate::{BLUE, GREEN, RED, colour, desktop_of, place};

#[test]
fn pixel_only_commits_do_not_trigger_js_metadata_churn_across_16_windows() {
    let (_folder, mut desktop) = desktop_of((256, 192), 1.);
    let mut client = Client::connect(&mut desktop);
    let mut windows = Vec::new();
    for i in 0..16 {
        let win = client.window(&format!("w{i}"), &mut desktop);
        client.draw(&win.surface, (48, 36), if i % 2 == 0 { RED } else { BLUE });
        windows.push(win);
    }
    client.settle(&mut desktop);
    for (i, _) in windows.iter().enumerate() {
        place(
            &mut desktop,
            &format!("w{i}"),
            ((i % 4) as i32 * 52, (i / 4) as i32 * 40),
        );
    }
    // Drain initial mapping/placement metadata notifications.
    let _ = desktop.take_changed();
    let _ = desktop.take_meta_changed();

    // All 16 windows commit same-size animation frames: compositor repaints, JS metadata stays idle.
    for round in 0..4 {
        let color = if round % 2 == 0 { GREEN } else { RED };
        for win in &windows {
            client.draw(&win.surface, (48, 36), color);
        }
        client.settle(&mut desktop);
        assert!(desktop.take_changed(), "pixel commit must schedule repaint");
        assert!(
            !desktop.take_meta_changed(),
            "same-size pixel commits must not re-serialize window metadata"
        );
    }

    // Resizing one window immediately marks metadata dirty again.
    client.draw(&windows[0].surface, (60, 44), BLUE);
    client.settle(&mut desktop);
    assert!(desktop.take_changed());
    assert!(
        desktop.take_meta_changed(),
        "window size change must notify JS metadata"
    );

    let frame = desktop.render().expect("16-window frame renders cleanly");
    assert_eq!(colour(&frame, 24, 18), [0, 0, 255]);
}

#[test]
fn rapid_resize_flood_coalesces_until_client_ack_and_converges_to_final_size() {
    let (_folder, mut desktop) = desktop_of((256, 192), 1.);
    let mut client = Client::connect(&mut desktop);
    let win = client.window("heavy", &mut desktop);
    client.draw(&win.surface, (64, 48), RED);
    client.settle(&mut desktop);

    let id = desktop.windows()[0].id;
    // Flood 150 resize steps without letting the client commit between steps.
    for step in 1..=150 {
        let w = 64 + (step % 47);
        let h = 48 + (step % 37);
        assert!(desktop.resize(id, (w, h)));
    }
    // Client processes the single in-flight configure and acks/commits it.
    client.settle(&mut desktop);
    let first_offered = client.events.size;
    assert_eq!(first_offered, (65, 49), "first configure is dispatched immediately");
    client.draw(&win.surface, first_offered, GREEN);
    client.settle(&mut desktop);

    // Upon commit ack, the compositor flushes only the latest coalesced size (step 150).
    let expected_final = (64 + (150 % 47), 48 + (150 % 37));
    assert_eq!(
        client.events.size, expected_final,
        "coalesced resize must converge straight to the latest requested size"
    );
    client.draw(&win.surface, expected_final, BLUE);
    client.settle(&mut desktop);
    assert_eq!(desktop.windows()[0].size, Some(expected_final));
}
