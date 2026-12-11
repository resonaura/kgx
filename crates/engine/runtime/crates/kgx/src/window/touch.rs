// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63373.

use super::*;
use crate::{TouchEvent, gestures::RecognizedTouchGesture};

impl Window {
    pub(super) fn dispatch_touch_event(&mut self, event: &TouchEvent, cx: &mut App) {
        let mut tapped = false;
        for gesture in self
            .touch_gestures
            .handle_event(event, cx.background_executor().now())
        {
            tapped |= matches!(gesture, RecognizedTouchGesture::Tap { .. });
            self.dispatch_recognized_touch_gesture(gesture, cx);
        }
        // A platform may inspect text-input acceptance synchronously after release.
        if tapped && self.invalidator.is_dirty() {
            self.draw(cx).clear(cx);
        }
        if cx.reduce_motion() {
            self.touch_gestures.discard_momentum();
        }
        if self.touch_gestures.has_momentum() {
            self.schedule_touch_momentum_tick();
        }
    }

    pub(super) fn dispatch_recognized_touch_gesture(
        &mut self,
        gesture: RecognizedTouchGesture,
        cx: &mut App,
    ) {
        match gesture {
            RecognizedTouchGesture::Scroll(scroll) => {
                self.mouse_position = scroll.position;
                self.pointer_outside = false;
                if !scroll.delta.pixel_delta(self.line_height()).is_zero() {
                    self.scroll_hover_suppressed = true;
                }
                cx.propagate_event = true;
                self.dispatch_mouse_event(&scroll, cx);
            }
            RecognizedTouchGesture::Tap { down, up } => {
                self.mouse_position = up.position;
                self.pointer_outside = false;
                self.scroll_hover_suppressed = false;
                cx.propagate_event = true;
                self.dispatch_mouse_event(&down, cx);
                cx.propagate_event = true;
                self.dispatch_mouse_event(&up, cx);
            }
        }
    }

    fn schedule_touch_momentum_tick(&mut self) {
        if self.touch_momentum_scheduled {
            return;
        }
        self.touch_momentum_scheduled = true;
        self.on_next_frame(|window, cx| {
            window.touch_momentum_scheduled = false;
            if cx.reduce_motion() {
                window.touch_gestures.discard_momentum();
            }
            if let Some(gesture) = window
                .touch_gestures
                .tick_momentum(cx.background_executor().now())
            {
                window.dispatch_recognized_touch_gesture(gesture, cx);
            }
            if window.touch_gestures.has_momentum() {
                window.schedule_touch_momentum_tick();
            }
        });
    }
}

#[cfg(test)]
mod tests;
