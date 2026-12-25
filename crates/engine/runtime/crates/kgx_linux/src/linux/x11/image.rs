// SPDX-License-Identifier: Apache-2.0

//! Frames from memory in X11 windows. Only what changed goes to the server.

use std::rc::Rc;

use anyhow::{Context as _, ensure};
use kgx_soft::DirtyRect;
use x11rb::{
    connection::{Connection, RequestConnection},
    protocol::xproto::{self, ConnectionExt as _},
    xcb_ffi::XCBConnection,
};

use crate::linux::cpu::{Image, Presenter};

/// The part of a request that is not pixels.
const HEADER: usize = 64;

pub(crate) struct ImagePresenter {
    xcb: Rc<XCBConnection>,
    window: xproto::Window,
    gc: xproto::Gcontext,
    depth: u8,
    /// The rows of one request, side by side.
    rows: Vec<u8>,
}

impl ImagePresenter {
    pub(crate) fn new(
        xcb: &Rc<XCBConnection>,
        window: xproto::Window,
        depth: u8,
    ) -> anyhow::Result<Self> {
        let setup = xcb.setup();
        let words = setup
            .pixmap_formats
            .iter()
            .any(|format| format.depth == depth && format.bits_per_pixel == 32);
        ensure!(words, "pixels of depth {depth} are not 32 bits wide");
        ensure!(
            setup.image_byte_order == xproto::ImageOrder::LSB_FIRST,
            "the server stores pixels with the highest byte first"
        );
        let gc = xcb.generate_id()?;
        xcb.create_gc(
            gc,
            window,
            &xproto::CreateGCAux::new().graphics_exposures(0),
        )?
        .check()
        .context("no graphics context")?;
        Ok(Self {
            xcb: Rc::clone(xcb),
            window,
            gc,
            depth,
            rows: Vec::new(),
        })
    }
}

impl Presenter for ImagePresenter {
    fn present(&mut self, image: Image<'_>, damage: &[DirtyRect]) -> anyhow::Result<()> {
        let stride = image.width as usize * 4;
        let room = self.xcb.maximum_request_bytes().saturating_sub(HEADER);
        for part in damage {
            let width = part.width as usize * 4;
            ensure!(width <= room, "a row does not fit into a request");
            let at_once = (room / width.max(1)) as u32;
            let mut y = part.y;
            while y < part.y + part.height {
                let height = at_once.min(part.y + part.height - y);
                self.rows.clear();
                for row in y..y + height {
                    let start = row as usize * stride + part.x as usize * 4;
                    self.rows
                        .extend_from_slice(&image.pixels[start..start + width]);
                }
                self.xcb.put_image(
                    xproto::ImageFormat::Z_PIXMAP,
                    self.window,
                    self.gc,
                    part.width as u16,
                    height as u16,
                    part.x as i16,
                    y as i16,
                    0,
                    self.depth,
                    &self.rows,
                )?;
                y += height;
            }
        }
        self.xcb.flush()?;
        Ok(())
    }
}

impl Drop for ImagePresenter {
    fn drop(&mut self) {
        // The connection may be gone before the window is.
        let _ = self.xcb.free_gc(self.gc);
    }
}
