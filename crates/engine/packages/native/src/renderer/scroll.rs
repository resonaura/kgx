// SPDX-License-Identifier: Apache-2.0.
//! Scroll controls share the view's state on every host, never a thread's last painted view.
use crate::renderer::KazumiGXView;

impl KazumiGXView {
    pub(crate) fn scroll_to_offset(&self, id: u64, x: f32, y: f32) {
        if !self.set_virtual_list_offset(id, x, y) {
            if let Some(handle) = self.scroll_handles.get(&id) {
                handle.set_offset(kgx::point(kgx::px(x), kgx::px(y)));
            }
        }
    }

    pub(crate) fn scroll_to_child(&self, id: u64, index: usize, offset: f32) {
        if !self.queue_virtual_list_scroll(id, index, offset) {
            if let Some(handle) = self.scroll_handles.get(&id) {
                handle.scroll_to_item(index);
            }
        }
    }

    pub(crate) fn scroll_offset(&self, id: u64) -> Option<[f64; 2]> {
        self.virtual_list_offset(id).or_else(|| {
            self.scroll_handles.get(&id).map(|handle| {
                let offset = handle.offset();
                [
                    f64::from(f32::from(offset.x)),
                    f64::from(f32::from(offset.y)),
                ]
            })
        })
    }
}
