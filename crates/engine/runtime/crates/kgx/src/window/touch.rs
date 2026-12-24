// SPDX-License-Identifier: Apache-2.0
// Adapted from zed-industries/zed#63373.

use super::*;
use crate::{TouchEvent, TouchId, TouchPhase, gestures::RecognizedTouchGesture};

/// Touches as elements see them, before they are gestures.
#[derive(Default)]
pub(super) struct RawTouches {
    /// What is under the touch that is dispatched now.
    hit_test: HitTest,
    /// Those an element has taken.
    claimed: SmallVec<[TouchId; 4]>,
}

impl Hitbox {
    /// Whether the touch that is dispatched now is over the hitbox, and nothing in front of it
    /// blocks it. For listeners of [`TouchEvent`].
    pub fn is_under_touch(&self, window: &Window) -> bool {
        self.id.is_in(&window.raw_touches.hit_test)
    }
}

impl Window {
    /// Takes a touch that has just started: until it ends, KGX makes no tap and no scroll of it.
    /// For listeners of [`TouchEvent`], which go on to hear of it.
    pub fn claim_touch(&mut self, touch: TouchId) {
        if !self.raw_touches.claimed.contains(&touch) {
            self.raw_touches.claimed.push(touch);
        }
    }

    /// Lets the elements see a touch. Says whether one of them has taken it.
    fn dispatch_raw_touch(&mut self, event: &TouchEvent, cx: &mut App) -> bool {
        if event.phase == TouchPhase::Started {
            // A touch that starts again was lost before it ended.
            self.raw_touches.claimed.retain(|touch| *touch != event.id);
        }
        self.raw_touches.hit_test = self.rendered_frame.hit_test(event.position);
        cx.propagate_event = true;
        self.dispatch_to_mouse_listeners(event, cx);
        let claimed = self.raw_touches.claimed.contains(&event.id);
        if matches!(event.phase, TouchPhase::Ended | TouchPhase::Cancelled) {
            self.raw_touches.claimed.retain(|touch| *touch != event.id);
        }
        claimed
    }

    pub(super) fn dispatch_to_mouse_listeners(&mut self, event: &dyn Any, cx: &mut App) {
        let mut mouse_listeners = mem::take(&mut self.rendered_frame.mouse_listeners);

        // Capture phase, events bubble from back to front. Handlers for this phase are used for
        // special purposes, such as detecting events outside of a given Bounds.
        for listener in &mut mouse_listeners {
            let listener = listener.as_mut().unwrap();
            listener(event, DispatchPhase::Capture, self, cx);
            if !cx.propagate_event {
                break;
            }
        }

        // Bubble phase, where most normal handlers do their work.
        if cx.propagate_event {
            for listener in mouse_listeners.iter_mut().rev() {
                let listener = listener.as_mut().unwrap();
                listener(event, DispatchPhase::Bubble, self, cx);
                if !cx.propagate_event {
                    break;
                }
            }
        }

        self.rendered_frame.mouse_listeners = mouse_listeners;
    }

    pub(super) fn dispatch_touch_event(&mut self, event: &TouchEvent, cx: &mut App) {
        if self.dispatch_raw_touch(event, cx) {
            return;
        }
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
