// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! Opt-in GPU timestamp profiling of render passes (`KGX_GPU_PROFILE=1`).
//!
//! Every render pass started through the renderer gets a begin/end timestamp. Results are read
//! back a few frames later without stalling and summed per pass label; every five seconds the
//! average GPU milliseconds per frame of each label is printed to stderr.

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, LazyLock};

use collections::FxHashMap;
use web_time::{Duration, Instant};

/// Query slots per frame, two per pass.
const CAPACITY: u32 = 512;
/// Frames whose timestamps may be in flight at once.
const RING: usize = 3;
const REPORT: Duration = Duration::from_secs(5);

static ENABLED: LazyLock<bool> =
    LazyLock::new(|| std::env::var("KGX_GPU_PROFILE").is_ok_and(|value| value == "1"));

/// Whether profiling was asked for; the device must then be created with `TIMESTAMP_QUERY`.
pub(crate) fn enabled() -> bool {
    *ENABLED
}

struct Slot {
    readback: wgpu::Buffer,
    labels: Vec<String>,
    mapped: Arc<AtomicBool>,
    pending: bool,
}

struct Profiler {
    query_set: wgpu::QuerySet,
    resolve: wgpu::Buffer,
    slots: Vec<Slot>,
    next: usize,
    labels: Vec<String>,
    active: bool,
    period_ns: f64,
    totals: FxHashMap<String, (f64, u32)>,
    frames: u32,
    /// How much of the screen was drawn, summed over `measured` frames.
    drawn: f64,
    measured: u32,
    started: Instant,
}

thread_local! {
    static PROFILER: RefCell<Option<Profiler>> = const { RefCell::new(None) };
}

impl Profiler {
    fn new(device: &wgpu::Device, queue: &wgpu::Queue) -> Self {
        let bytes = u64::from(CAPACITY) * 8;
        let query_set = device.create_query_set(&wgpu::QuerySetDescriptor {
            label: Some("gpu_profile_queries"),
            ty: wgpu::QueryType::Timestamp,
            count: CAPACITY,
        });
        let resolve = device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("gpu_profile_resolve"),
            size: bytes,
            usage: wgpu::BufferUsages::QUERY_RESOLVE | wgpu::BufferUsages::COPY_SRC,
            mapped_at_creation: false,
        });
        let slots = (0..RING)
            .map(|_| Slot {
                readback: device.create_buffer(&wgpu::BufferDescriptor {
                    label: Some("gpu_profile_readback"),
                    size: bytes,
                    usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                    mapped_at_creation: false,
                }),
                labels: Vec::new(),
                mapped: Arc::new(AtomicBool::new(false)),
                pending: false,
            })
            .collect();
        Self {
            query_set,
            resolve,
            slots,
            next: 0,
            labels: Vec::new(),
            active: false,
            period_ns: f64::from(queue.get_timestamp_period()),
            totals: FxHashMap::default(),
            frames: 0,
            drawn: 0.0,
            measured: 0,
            started: Instant::now(),
        }
    }

    /// Sums the timestamps of every frame whose readback has landed.
    fn collect(&mut self) {
        for slot in &mut self.slots {
            if !slot.pending || !slot.mapped.load(Ordering::Acquire) {
                continue;
            }
            {
                let data = slot.readback.slice(..).get_mapped_range();
                let ticks: &[u64] = bytemuck::cast_slice(&data);
                for (index, label) in slot.labels.iter().enumerate() {
                    let (begin, end) = (ticks[index * 2], ticks[index * 2 + 1]);
                    let ms = end.saturating_sub(begin) as f64 * self.period_ns / 1e6;
                    let total = self.totals.entry(label.clone()).or_insert((0.0, 0));
                    total.0 += ms;
                    total.1 += 1;
                }
            }
            slot.readback.unmap();
            slot.mapped.store(false, Ordering::Release);
            slot.pending = false;
            self.frames += 1;
        }
        if self.started.elapsed() >= REPORT && self.frames > 0 {
            self.report();
        }
    }

    fn report(&mut self) {
        let frames = f64::from(self.frames);
        let mut rows: Vec<_> = self.totals.drain().collect();
        rows.sort_by(|a, b| b.1.0.total_cmp(&a.1.0));
        let sum: f64 = rows.iter().map(|(_, (ms, _))| ms).sum::<f64>() / frames;
        let detail = rows
            .iter()
            .map(|(label, (ms, count))| {
                format!("{label}={:.2}ms×{:.1}", ms / frames, f64::from(*count) / frames)
            })
            .collect::<Vec<_>>()
            .join(" ");
        let drawn = 100.0 * self.drawn / f64::from(self.measured.max(1));
        eprintln!(
            "[kgx-gpu] {} frames, {sum:.2}ms/frame, {drawn:.0}% of the screen drawn: {detail}",
            self.frames
        );
        (self.drawn, self.measured) = (0.0, 0);
        self.frames = 0;
        self.started = Instant::now();
    }
}

/// Notes how much of a target is drawn.
pub(super) fn damage([.., width, height]: [u32; 4], [.., all_width, all_height]: [u32; 4]) {
    if !enabled() {
        return;
    }
    let pixels = |width: u32, height: u32| f64::from(width) * f64::from(height);
    PROFILER.with(|cell| {
        if let Some(profiler) = cell.borrow_mut().as_mut() {
            profiler.drawn += pixels(width, height) / pixels(all_width.max(1), all_height.max(1));
            profiler.measured += 1;
        }
    });
}

/// Starts profiling a frame, reading back whatever earlier frames have finished.
pub(super) fn begin_frame(device: &wgpu::Device, queue: &wgpu::Queue) {
    if !enabled() || !device.features().contains(wgpu::Features::TIMESTAMP_QUERY) {
        return;
    }
    PROFILER.with(|cell| {
        let mut cell = cell.borrow_mut();
        let profiler = cell.get_or_insert_with(|| Profiler::new(device, queue));
        profiler.collect();
        profiler.labels.clear();
        profiler.active = !profiler.slots[profiler.next].pending;
    });
}

/// The query set and first index a pass labelled `label` writes its timestamps to.
pub(super) fn pass(label: &str) -> Option<(wgpu::QuerySet, u32)> {
    PROFILER.with(|cell| {
        let mut cell = cell.borrow_mut();
        let profiler = cell.as_mut().filter(|profiler| profiler.active)?;
        let index = profiler.labels.len() as u32 * 2;
        if index + 2 > CAPACITY {
            return None;
        }
        profiler.labels.push(label.to_owned());
        Some((profiler.query_set.clone(), index))
    })
}

/// The timestamp writes of a pass, borrowing the query set `pass` handed out.
pub(super) fn writes(slot: &Option<(wgpu::QuerySet, u32)>) -> Option<wgpu::RenderPassTimestampWrites<'_>> {
    slot.as_ref().map(|(query_set, index)| wgpu::RenderPassTimestampWrites {
        query_set,
        beginning_of_pass_write_index: Some(*index),
        end_of_pass_write_index: Some(*index + 1),
    })
}

/// Resolves this frame's timestamps into its readback buffer at the end of `encoder`.
pub(super) fn end_frame(encoder: &mut wgpu::CommandEncoder) {
    PROFILER.with(|cell| {
        let mut cell = cell.borrow_mut();
        let Some(profiler) = cell.as_mut().filter(|profiler| profiler.active) else {
            return;
        };
        let count = profiler.labels.len() as u32 * 2;
        if count == 0 {
            profiler.active = false;
            return;
        }
        let slot = &mut profiler.slots[profiler.next];
        encoder.resolve_query_set(&profiler.query_set, 0..count, &profiler.resolve, 0);
        encoder.copy_buffer_to_buffer(
            &profiler.resolve,
            0,
            &slot.readback,
            0,
            u64::from(count) * 8,
        );
        slot.labels = std::mem::take(&mut profiler.labels);
    });
}

/// Maps the readback of the frame just submitted; it is read in a later `begin_frame`.
pub(super) fn after_submit() {
    PROFILER.with(|cell| {
        let mut cell = cell.borrow_mut();
        let Some(profiler) = cell.as_mut().filter(|profiler| profiler.active) else {
            return;
        };
        profiler.active = false;
        let slot = &mut profiler.slots[profiler.next];
        let mapped = Arc::clone(&slot.mapped);
        slot.readback
            .slice(..)
            .map_async(wgpu::MapMode::Read, move |result| {
                if result.is_ok() {
                    mapped.store(true, Ordering::Release);
                }
            });
        slot.pending = true;
        profiler.next = (profiler.next + 1) % RING;
    });
}
