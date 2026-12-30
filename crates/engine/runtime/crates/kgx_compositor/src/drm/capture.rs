// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Direct compositor output frame capture stream for ScreenCast without `swaymsg` or `wf-recorder`.
//!
//! Each active capture session binds a local Unix stream socket (`0600`) in `$XDG_RUNTIME_DIR`
//! and streams raw tightly-packed BGRA frames directly from the compositor's physical or virtual
//! output render target at the requested FPS (e.g. consumed directly by `ffmpeg -f rawvideo`).

use std::collections::HashMap;
use std::io::Write as _;
use std::os::unix::fs::PermissionsExt as _;
use std::os::unix::net::{UnixListener, UnixStream};
use std::path::PathBuf;
use std::sync::Arc;
use std::sync::mpsc::{SyncSender, TrySendError, sync_channel};
use std::time::{Duration, Instant};

use anyhow::Context as _;

/// Public metadata for an active frame capture stream exposed to `@kgx/compositor`.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CaptureSessionInfo {
    pub id: String,
    pub output: String,
    pub socket: String,
    pub width: u32,
    pub height: u32,
    pub fps: u32,
    pub pixel_format: String,
}

struct CaptureSession {
    info: CaptureSessionInfo,
    path: PathBuf,
    listener: UnixListener,
    client: Option<Reader>,
    interval: Duration,
    pointer: bool,
    last_frame: Option<Instant>,
}

impl Drop for CaptureSession {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Manages active per-output frame capture streams.
#[derive(Default)]
pub(crate) struct CaptureManager {
    sessions: HashMap<String, CaptureSession>,
}

impl CaptureManager {
    pub(crate) fn start(
        &mut self,
        id: String,
        output: String,
        width: u32,
        height: u32,
        fps: u32,
        format: wgpu::TextureFormat,
        pointer: bool,
    ) -> anyhow::Result<CaptureSessionInfo> {
        self.stop(&id);
        let safe_id: String = id
            .chars()
            .filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
            .take(48)
            .collect();
        anyhow::ensure!(!safe_id.is_empty(), "capture id cannot be empty");
        let runtime_dir = std::env::var_os("XDG_RUNTIME_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(std::env::temp_dir);
        let path = runtime_dir.join(format!("kgx-capture-{}-{safe_id}.sock", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let listener = UnixListener::bind(&path)
            .with_context(|| format!("binding capture socket {}", path.display()))?;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
        listener
            .set_nonblocking(true)
            .context("setting capture socket non-blocking")?;

        let fps = fps.clamp(1, 120);
        let pixel_format = match format {
            wgpu::TextureFormat::Bgra8Unorm => "bgra",
            _ => "rgba",
        };
        let info = CaptureSessionInfo {
            id: id.clone(),
            output,
            socket: path.display().to_string(),
            width,
            height,
            fps,
            pixel_format: pixel_format.into(),
        };
        self.sessions.insert(
            id,
            CaptureSession {
                info: info.clone(),
                path,
                listener,
                client: None,
                interval: Duration::from_nanos(1_000_000_000 / u64::from(fps)),
                last_frame: None,
                pointer,
            },
        );
        Ok(info)
    }

    pub(crate) fn stop(&mut self, id: &str) -> bool {
        self.sessions.remove(id).is_some()
    }

    pub(crate) fn list(&self) -> Vec<CaptureSessionInfo> {
        let mut out: Vec<_> = self.sessions.values().map(|s| s.info.clone()).collect();
        out.sort_by(|a, b| a.id.cmp(&b.id));
        out
    }

    /// Accepts any pending capture reader and reports whether any output needs a frame readback now.
    pub(crate) fn has_due_capture(&mut self, now: Instant) -> bool {
        let mut needed = false;
        for session in self.sessions.values_mut() {
            if session.client.is_none()
                && let Ok((stream, _)) = session.listener.accept()
            {
                session.client = Reader::new(stream);
            }
            if session.client.is_some()
                && session
                    .last_frame
                    .is_none_or(|last| now.duration_since(last) >= session.interval)
            {
                needed = true;
            }
        }
        needed
    }

    /// Accepts any pending capture reader and reports whether `output` needs a frame readback now.
    pub(crate) fn needs_frame(&mut self, output: &str, now: Instant) -> bool {
        let mut needed = false;
        for session in self.sessions.values_mut() {
            if session.info.output != output {
                continue;
            }
            if session.client.is_none()
                && let Ok((stream, _)) = session.listener.accept()
            {
                session.client = Reader::new(stream);
            }
            if session.client.is_some()
                && session
                    .last_frame
                    .is_none_or(|last| now.duration_since(last) >= session.interval)
            {
                needed = true;
            }
        }
        needed
    }

    /// Writes a freshly rendered output frame to every ready capture subscriber on `output`. The
    /// pointer is not in it, so it is laid over the frame for those that want to see it.
    pub(crate) fn submit_frame(
        &mut self,
        output: &str,
        width: u32,
        height: u32,
        pixels: &mut Arc<Vec<u8>>,
        pointer: Option<Stamp<'_>>,
    ) {
        self.hand_out(output, width, height, pixels, false);
        if self.sessions.values().any(|one| one.pointer && one.info.output == output) {
            if let Some(stamp) = pointer {
                stamp.onto(Arc::<Vec<u8>>::make_mut(pixels), width as usize);
            }
            self.hand_out(output, width, height, pixels, true);
        }
    }

    fn hand_out(
        &mut self,
        output: &str,
        width: u32,
        height: u32,
        pixels: &Arc<Vec<u8>>,
        pointer: bool,
    ) {
        let now = Instant::now();
        for session in self.sessions.values_mut() {
            if session.info.output != output || session.pointer != pointer {
                continue;
            }
            if session.info.width != width || session.info.height != height {
                session.info.width = width;
                session.info.height = height;
            }
            if session
                .last_frame
                .is_some_and(|last| now.duration_since(last) < session.interval)
            {
                continue;
            }
            let Some(reader) = &session.client else {
                continue;
            };
            match reader.0.try_send(Arc::clone(pixels)) {
                Ok(()) => session.last_frame = Some(now),
                // It still takes the last one. A frame less there is better than a wait here.
                Err(TrySendError::Full(_)) => {}
                Err(TrySendError::Disconnected(_)) => session.client = None,
            }
        }
    }
}

/// Room for `needed` bytes, in the old place unless a reader still has the frame that is there.
pub(crate) fn room(pixels: &mut Arc<Vec<u8>>, needed: usize) -> &mut [u8] {
    if pixels.len() != needed || Arc::get_mut(pixels).is_none() {
        *pixels = Arc::new(vec![0; needed]);
    }
    Arc::<Vec<u8>>::make_mut(pixels)
}

/// A small picture with premultiplied colors that goes onto a frame.
pub(crate) struct Stamp<'a> {
    pub(crate) bgra: &'a [u8],
    pub(crate) width: usize,
    pub(crate) at: (i32, i32),
}

impl Stamp<'_> {
    /// Lays it over `frame`, whose rows are `width` pixels, as far as it is inside.
    pub(crate) fn onto(&self, frame: &mut [u8], width: usize) {
        for (row, line) in self.bgra.chunks_exact(self.width * 4).enumerate() {
            let Ok(y) = usize::try_from(self.at.1 + row as i32) else { continue };
            for (column, ink) in line.chunks_exact(4).enumerate() {
                let Ok(x) = usize::try_from(self.at.0 + column as i32) else { continue };
                if ink[3] == 0 || x >= width {
                    continue;
                }
                let start = (y * width + x) * 4;
                let Some(under) = frame.get_mut(start..start + 4) else { return };
                let rest = 255 - u16::from(ink[3]);
                for channel in 0..3 {
                    let kept = (u16::from(under[channel]) * rest + 127) / 255;
                    under[channel] = u16::from(ink[channel]).saturating_add(kept).min(255) as u8;
                }
            }
        }
    }
}

/// Whoever reads the stream. A thread writes to it, so that a slow reader never holds up the
/// screen: a frame is many times larger than what a socket takes at once.
struct Reader(SyncSender<Arc<Vec<u8>>>);

impl Reader {
    fn new(mut stream: UnixStream) -> Option<Self> {
        let (sender, frames) = sync_channel::<Arc<Vec<u8>>>(1);
        stream.set_nonblocking(false).ok()?;
        std::thread::Builder::new()
            .name("kgx-capture".into())
            .spawn(move || {
                for frame in frames {
                    if stream.write_all(&frame).is_err() {
                        return;
                    }
                }
            })
            .ok()?;
        Some(Self(sender))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read as _;

    #[test]
    fn the_cursor_is_laid_over_the_frame_and_cut_at_its_sides() {
        let mut ink = vec![0u8; 2 * 2 * 4];
        ink[..4].copy_from_slice(&[10, 20, 30, 255]);
        ink[12..].copy_from_slice(&[0, 0, 0, 128]);
        let stamp = |at| Stamp { bgra: &ink, width: 2, at };
        let mut frame = vec![200u8; 3 * 3 * 4];
        stamp((1, 1)).onto(&mut frame, 3);
        assert_eq!(frame[16..19], [10, 20, 30]);
        assert_eq!(frame[20..23], [200; 3]);
        assert_eq!(frame[32..35], [100; 3]);
        let mut frame = vec![200u8; 3 * 3 * 4];
        stamp((-1, -1)).onto(&mut frame, 3);
        assert_eq!(frame[..3], [100; 3]);
        assert!(frame[4..].iter().all(|byte| *byte == 200));
        stamp((2, 2)).onto(&mut frame, 3);
        assert_eq!(frame[32..35], [10, 20, 30]);
        assert_eq!(frame[24..32], [200; 8]);
    }

    #[test]
    fn a_slow_reader_gets_whole_frames_and_holds_nobody_up() {
        let (ours, mut theirs) = UnixStream::pair().unwrap();
        let reader = Reader::new(ours).unwrap();
        let frame = |value: u8| Arc::new(vec![value; 4 << 20]);
        let begun = Instant::now();
        let sent: Vec<u8> = (1..=9).filter(|n| reader.0.try_send(frame(*n)).is_ok()).collect();
        assert!(begun.elapsed() < Duration::from_millis(500));
        assert!((1..=3).contains(&sent.len()), "{sent:?}");
        drop(reader);
        let mut got = Vec::new();
        theirs.read_to_end(&mut got).unwrap();
        assert_eq!(got.len(), sent.len() * (4 << 20));
        let whole = got.chunks(4 << 20).zip(&sent);
        assert!(whole.into_iter().all(|(chunk, value)| chunk.iter().all(|byte| byte == value)));
    }
}
