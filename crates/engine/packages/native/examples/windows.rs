// SPDX-License-Identifier: Apache-2.0.
//! Real embedded-host window verification; no N-API or headless renderer.
#[cfg(target_os = "macos")]
fn main() -> Result<(), String> {
    probe::run()
}

#[cfg(not(target_os = "macos"))]
fn main() -> Result<(), String> {
    Err("NOT VERIFIED: this embedded lifecycle probe requires macOS".into())
}

#[cfg(target_os = "macos")]
mod probe {
    use kgx_native::{EmbeddedKazumiGXRenderer, EventCallback, WindowOptions};
    use serde_json::json;
    use std::{
        cell::RefCell,
        sync::Arc,
        thread,
        time::{Duration, Instant},
    };

    thread_local! {
        static CALLBACK_OWNER: RefCell<Option<EmbeddedKazumiGXRenderer>> = const { RefCell::new(None) };
    }

    fn open(name: &str, width: f64) -> Result<EmbeddedKazumiGXRenderer, String> {
        open_with_callback(name, width, None)
    }

    fn open_with_callback(
        name: &str,
        width: f64,
        callback: Option<EventCallback>,
    ) -> Result<EmbeddedKazumiGXRenderer, String> {
        let renderer = EmbeddedKazumiGXRenderer::new(callback);
        renderer.init(Some(WindowOptions {
            title: Some(format!("KGX {name}")),
            width: Some(400.0),
            height: Some(180.0),
            focus: Some(false),
            ..WindowOptions::default()
        }))?;
        renderer.apply_batch(&json!([
            ["createElement", 1, "div"],
            ["setStyle", 1, {"width": width, "padding": 20, "fontSize": 20, "userSelect": "text"}],
            ["createElement", 2, "text"], ["setText", 2, name],
            ["appendChild", 1, 2], ["setRoot", 1]
        ]).to_string())?;
        assert!(renderer.tick()?, "The embedded application did not start");
        renderer.get_window_size(Some(true))?;
        assert_eq!(renderer.get_painted_text(), [name]);
        Ok(renderer)
    }

    fn selected(renderer: &EmbeddedKazumiGXRenderer) -> Result<Option<String>, String> {
        renderer.simulate_mouse_down(8.0, 30.0, Some(0), None)?;
        renderer.simulate_mouse_move(320.0, 30.0, Some(0), None)?;
        renderer.simulate_mouse_up(320.0, 30.0, Some(0), None)?;
        Ok(renderer.get_selected_text())
    }

    pub(super) fn run() -> Result<(), String> {
        let one = open_with_callback(
            "AAAAAlpha",
            160.0,
            Some(Arc::new(|event| {
                if event.event_type == "click" {
                    CALLBACK_OWNER.with(|owner| drop(owner.borrow_mut().take()));
                }
            })),
        )?;
        let two = open("BBBBBravo", 220.0)?;
        let three = open("CCCCCharlie", 280.0)?;
        for (renderer, name, width) in [
            (&one, "AAAAAlpha", 160.0),
            (&two, "BBBBBravo", 220.0),
            (&three, "CCCCCharlie", 280.0),
        ] {
            assert!(renderer.is_window_open());
            assert_eq!(renderer.get_painted_text(), [name]);
            let bounds = renderer
                .get_element_bounds(1.0, Some(true))?
                .ok_or("The embedded root has no painted bounds")?;
            assert!((bounds.width - width).abs() < 1.0);
        }
        // All renderers use the same ids; a neighbor's last paint cannot own selection.
        three.get_window_size(Some(true))?;
        assert_eq!(selected(&one)?.as_deref(), Some("AAAAAlpha"));
        assert_eq!(two.get_selected_text(), None);
        assert_eq!(three.get_selected_text(), None);
        one.clear_selection()?;
        one.apply_batch(&json!([["setText", 2, "AAAAAlpha again"]]).to_string())?;
        one.get_window_size(Some(true))?;
        assert_eq!(one.get_painted_text(), ["AAAAAlpha again"]);
        assert_eq!(two.get_painted_text(), ["BBBBBravo"]);
        assert_eq!(three.get_painted_text(), ["CCCCCharlie"]);
        println!("PASS embedded paint, bounds and selection stay with their windows");

        // Dropping an owner must not leave an unowned window that prevents final shutdown.
        drop(open("Disposed embedded", 200.0)?);
        assert!(one.tick()?);
        CALLBACK_OWNER.with(|owner| -> Result<(), String> {
            *owner.borrow_mut() = Some(open("Disposed from callback", 260.0)?);
            Ok(())
        })?;
        one.apply_batch(&json!([["setEventListener", 1, "click", true]]).to_string())?;
        one.get_window_size(Some(true))?;
        one.simulate_click(8.0, 8.0, Some(0), None)?;
        assert!(
            CALLBACK_OWNER.with(|owner| owner.borrow().is_none()),
            "The callback did not release its owner"
        );
        assert!(one.tick()?); // Drain disposal after the enclosing event update releases the app.
        assert!(two.close_window()?);
        assert!(!two.close_window()?);
        assert!(!two.is_window_open());
        assert!(one.is_window_open() && three.is_window_open());
        three.apply_batch(&json!([["setText", 2, "CCCCCharlie survives"]]).to_string())?;
        three.get_window_size(Some(true))?;
        assert_eq!(three.get_painted_text(), ["CCCCCharlie survives"]);
        println!("PASS embedded intermediate closure leaves neighbors drawing");

        one.set_keep_running(true)?;
        assert!(one.close_window()?);
        assert!(three.close_window()?);
        for _ in 0..20 {
            assert!(
                one.tick()?,
                "The empty embedded application unexpectedly stopped"
            );
            thread::sleep(Duration::from_millis(8));
        }
        assert!(!one.is_window_open() && !two.is_window_open() && !three.is_window_open());
        let reopened = open("Reopened embedded", 240.0)?;
        assert!(!one.is_window_open() && !two.is_window_open() && !three.is_window_open());
        reopened.set_keep_running(false)?;
        assert!(reopened.close_window()?);
        let deadline = Instant::now() + Duration::from_secs(3);
        while reopened.tick()? {
            if Instant::now() > deadline {
                return Err("The final embedded window did not end its application".into());
            }
            thread::sleep(Duration::from_millis(8));
        }
        assert!(!reopened.is_window_open());
        println!("PASS embedded windows reopened and final shutdown returned normally");
        Ok(())
    }
}
