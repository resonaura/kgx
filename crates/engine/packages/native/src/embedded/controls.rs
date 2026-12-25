//! Focus, selection, scroll, motion, debug overlay, and performance metrics
//! methods for [`EmbeddedKazumiGXRenderer`].

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
use std::sync::mpsc::sync_channel;

#[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
use crate::renderer::{recv_ui_response_raw, UiCommand};
#[cfg(target_os = "macos")]
use crate::windowing::update_window_raw;
use crate::renderer::{raw_element_id, ElementBounds};
use crate::scroll_state::NativeScrollState;

use super::EmbeddedKazumiGXRenderer;

impl EmbeddedKazumiGXRenderer {
    pub fn focus_element(&self, element_id: f64) -> Result<(), String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.request_focus(id, window, cx);
            window.refresh();
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusElement(id));
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn focus_next(&self) -> Result<(), String> {
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, |_v, w, cx| w.focus_next(cx));
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusNext);
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn focus_previous(&self) -> Result<(), String> {
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, |_v, w, cx| w.focus_prev(cx));
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusPrevious);
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_focused_element_id(&self) -> Result<Option<f64>, String> {
        if self.headless.is_some() {
            return Ok(None);
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, |view, window, _cx| {
            view.focused_element_id(window).map(|id| id as f64)
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetFocusedElementId { response })?;
            return recv_ui_response_raw(receiver, "the focused element id query")
                .map(|id| id.map(|id| id as f64));
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn focus_next_within(&self, element_id: f64) -> Result<(), String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.focus_next_within(id, window, cx);
            cx.notify();
            window.refresh();
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusNextWithin(id));
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn focus_previous_within(&self, element_id: f64) -> Result<(), String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.focus_previous_within(id, window, cx);
            cx.notify();
            window.refresh();
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::FocusPreviousWithin(id));
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn set_window_key_events(
        &self,
        key_down: bool,
        key_up: bool,
        event_id: f64,
    ) -> Result<(), String> {
        let event_id = raw_element_id(event_id)?;
        if !key_down && !key_up && *self.initialized.lock().unwrap() && !self.is_window_open() {
            return Ok(());
        }
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.window_key_down = key_down;
            view.window_key_up = key_up;
            view.window_key_event_id = event_id;
            cx.notify();
            window.refresh();
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetWindowKeyEvents {
            key_down,
            key_up,
            event_id,
        });
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn blur(&self) -> Result<(), String> {
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, |_v, w, _cx| w.blur());
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::Blur);
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn set_window_selection_change(&self, enabled: bool, event_id: f64) -> Result<(), String> {
        let event_id = raw_element_id(event_id)?;
        if !enabled && *self.initialized.lock().unwrap() && !self.is_window_open() {
            return Ok(());
        }
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.set_selection_change_listener(enabled, event_id);
            cx.notify();
            window.refresh();
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::SetWindowSelectionChange { enabled, event_id });
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_selected_text(&self) -> Option<String> {
        self.selection.lock().selected_text()
    }

    pub fn clear_selection(&self) -> Result<(), String> {
        self.selection.lock().clear();
        self.request_invalidate()
    }

    pub fn scroll_to(&self, element_id: f64, x: f64, y: f64) -> Result<(), String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.scroll_to_offset(id, x as f32, y as f32);
            cx.notify();
            if window.drawn_frames() == 0 {
                window.refresh();
            }
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ScrollTo {
            id,
            x: x as f32,
            y: y as f32,
        });
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn scroll_to_item(
        &self,
        element_id: f64,
        index: f64,
        offset_in_item: Option<f64>,
    ) -> Result<(), String> {
        let id = raw_element_id(element_id)?;
        let index = index as usize;
        let offset = offset_in_item.unwrap_or(0.0) as f32;
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            view.scroll_to_child(id, index, offset);
            cx.notify();
            if window.drawn_frames() == 0 {
                window.refresh();
            }
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ScrollToItem { id, index, offset });
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn scroll_into_view(&self, element_id: f64) -> Result<(), String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            if view.scroll_element_into_view(id) {
                cx.notify();
                window.refresh();
            }
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        return self.send_ui_command(UiCommand::ScrollIntoView { id });
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_list_scroll_top(&self, element_id: f64) -> Result<Option<Vec<f64>>, String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(None);
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, _window, _cx| {
            view.virtual_list_scroll_top(id).map(|top| top.to_vec())
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetListScrollTop { id, response })?;
            return Ok(recv_ui_response_raw(receiver, "the KGX list scroll query")?.map(|t| t.to_vec()));
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_layout_bounds(&self, element_id: f64) -> Result<Option<ElementBounds>, String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(None);
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, _cx| {
            view.layout_bounds(id, window).map(ElementBounds::from_painted)
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetLayoutBounds { id, response })?;
            return Ok(recv_ui_response_raw(receiver, "the KGX layout query")?
                .map(ElementBounds::from_painted));
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_scroll_offset(&self, element_id: f64) -> Result<Option<Vec<f64>>, String> {
        let id = raw_element_id(element_id)?;
        if self.headless.is_some() {
            return Ok(None);
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, _window, _cx| {
            view.scroll_offset(id).map(|offset| offset.to_vec())
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetScrollOffset { id, response })?;
            return Ok(recv_ui_response_raw(receiver, "the KGX scroll query")?.map(|[x, y]| vec![x, y]));
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_scroll_state(&self, scroll_id: String) -> Result<Option<NativeScrollState>, String> {
        if self.headless.is_some() {
            return Ok(None);
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, _window, _cx| {
            crate::scroll_state::get_scroll_state_by_id(&view.scroll_registry, &scroll_id)
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::GetScrollState { scroll_id, response })?;
            return recv_ui_response_raw(receiver, "the native scroll state query");
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn scroll_to_id(&self, scroll_id: String, x: f64, y: f64) -> Result<bool, String> {
        if self.headless.is_some() {
            return Ok(false);
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            let moved = crate::scroll_state::scroll_to_by_id(&view.scroll_registry, &scroll_id, x, y);
            if moved {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            moved
        });

        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::ScrollToId { scroll_id, x, y, response })?;
            return recv_ui_response_raw(receiver, "the native scroll_to_id command");
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn set_motion_value(&self, id: String, value: f64) -> Result<(), String> {
        if self.headless.is_some() {
            crate::motion_values::set_motion_value(&id, value, web_time::Instant::now());
            return Ok(());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            let now = view.clock.now();
            if crate::motion_values::set_motion_value(&id, value, now) {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
        });
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::SetMotionValue { id, value, response })?;
            return recv_ui_response_raw(receiver, "set_motion_value");
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn get_motion_value(&self, id: String) -> Result<Option<f64>, String> {
        Ok(crate::motion_values::get_motion_value(&id))
    }

    pub fn animate_motion_value(&self, id: String, spec_json: String) -> Result<(), String> {
        if self.headless.is_some() {
            return crate::motion_values::animate_motion_value(
                &id,
                &spec_json,
                web_time::Instant::now(),
            );
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            let now = view.clock.now();
            let res = crate::motion_values::animate_motion_value(&id, &spec_json, now);
            if res.is_ok() {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            res
        })?;
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::AnimateMotionValue { id, spec_json, response })?;
            return recv_ui_response_raw(receiver, "animate_motion_value")?;
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }

    pub fn configure_motion_value(&self, id: String, config_json: String) -> Result<(), String> {
        if self.headless.is_some() {
            return crate::motion_values::configure_motion_value(
                &id,
                &config_json,
                web_time::Instant::now(),
            )
            .map(|_| ());
        }
        #[cfg(target_os = "macos")]
        return update_window_raw(&self.window, move |view, window, cx| {
            let now = view.clock.now();
            let res = crate::motion_values::configure_motion_value(&id, &config_json, now);
            if matches!(res, Ok(true)) {
                cx.notify();
                if window.drawn_frames() == 0 {
                    window.refresh();
                }
            }
            res.map(|_| ())
        })?;
        #[cfg(any(target_os = "windows", target_os = "linux", target_os = "freebsd"))]
        {
            let (response, receiver) = sync_channel(1);
            self.send_ui_command(UiCommand::ConfigureMotionValue {
                id,
                config_json,
                response,
            })?;
            return recv_ui_response_raw(receiver, "configure_motion_value")?;
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux", target_os = "freebsd")))]
        Err("Unsupported operating system".to_string())
    }
}
