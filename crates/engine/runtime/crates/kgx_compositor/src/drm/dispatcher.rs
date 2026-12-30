// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! `calloop`-backed [`kgx::PlatformDispatcher`] for the bare-metal DRM session platform.

use std::collections::BinaryHeap;
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant};

use kgx::{
    PlatformDispatcher, Priority, PriorityQueueReceiver, PriorityQueueSender, RunnableVariant,
    profiler,
};
use parking_lot::{Condvar, Mutex};
use smithay::reexports::calloop;

const MIN_WORKER_THREADS: usize = 2;

pub(crate) struct DrmDispatcher {
    main_sender: calloop::channel::Sender<RunnableVariant>,
    background_sender: PriorityQueueSender<RunnableVariant>,
    timers: Arc<TimerQueue>,
    main_thread_id: thread::ThreadId,
}

impl DrmDispatcher {
    pub(crate) fn new(main_sender: calloop::channel::Sender<RunnableVariant>) -> Self {
        let (background_sender, background_receiver) = PriorityQueueReceiver::new();
        let workers = thread::available_parallelism()
            .map_or(MIN_WORKER_THREADS, |n| n.get().max(MIN_WORKER_THREADS));
        for idx in 0..workers {
            let rx: PriorityQueueReceiver<RunnableVariant> = background_receiver.clone();
            thread::Builder::new()
                .name(format!("DrmWorker-{idx}"))
                .spawn(move || {
                    for runnable in rx.iter() {
                        run_task(runnable);
                    }
                })
                .expect("failed to spawn DRM background worker");
        }

        let timers = Arc::new(TimerQueue {
            state: Mutex::new(TimerState {
                heap: BinaryHeap::new(),
                seq: 0,
            }),
            condvar: Condvar::new(),
        });
        thread::Builder::new()
            .name("DrmTimer".into())
            .spawn({
                let timers = Arc::clone(&timers);
                move || timers.run()
            })
            .expect("failed to spawn DRM timer thread");

        Self {
            main_sender,
            background_sender,
            timers,
            main_thread_id: thread::current().id(),
        }
    }
}

impl PlatformDispatcher for DrmDispatcher {
    fn is_main_thread(&self) -> bool {
        thread::current().id() == self.main_thread_id
    }

    fn dispatch(&self, runnable: RunnableVariant, priority: Priority) {
        if let Err(error) = self.background_sender.send(priority, runnable) {
            std::mem::forget(error);
        }
    }

    fn dispatch_on_main_thread(&self, runnable: RunnableVariant, _priority: Priority) {
        if let Err(error) = self.main_sender.send(runnable) {
            std::mem::forget(error);
        }
    }

    fn dispatch_after(&self, duration: Duration, runnable: RunnableVariant) {
        self.timers.push(Instant::now() + duration, runnable);
    }

    fn spawn_realtime(&self, function: Box<dyn FnOnce() + Send>) {
        thread::Builder::new()
            .name("DrmRealtime".into())
            .spawn(function)
            .expect("failed to spawn DRM realtime thread");
    }
}

pub(crate) fn run_task(runnable: RunnableVariant) {
    let location = runnable.metadata().location;
    let spawned = runnable.metadata().spawned;
    profiler::update_running_task(spawned, location);
    runnable.run();
    profiler::save_task_timing();
}

struct TimerQueue {
    state: Mutex<TimerState>,
    condvar: Condvar,
}

struct TimerState {
    heap: BinaryHeap<TimerEntry>,
    seq: u64,
}

impl TimerQueue {
    fn push(&self, due: Instant, runnable: RunnableVariant) {
        let mut state = self.state.lock();
        let seq = state.seq;
        state.seq += 1;
        state.heap.push(TimerEntry { due, seq, runnable });
        self.condvar.notify_one();
    }

    fn run(&self) {
        let mut state = self.state.lock();
        loop {
            let Some(due) = state.heap.peek().map(|entry| entry.due) else {
                self.condvar.wait(&mut state);
                continue;
            };
            if due > Instant::now() {
                self.condvar.wait_until(&mut state, due);
                continue;
            }
            let Some(entry) = state.heap.pop() else {
                continue;
            };
            drop(state);
            run_task(entry.runnable);
            state = self.state.lock();
        }
    }
}

struct TimerEntry {
    due: Instant,
    seq: u64,
    runnable: RunnableVariant,
}

impl PartialEq for TimerEntry {
    fn eq(&self, other: &Self) -> bool {
        self.due == other.due && self.seq == other.seq
    }
}

impl Eq for TimerEntry {}

impl PartialOrd for TimerEntry {
    fn partial_cmp(&self, other: &Self) -> Option<std::cmp::Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for TimerEntry {
    fn cmp(&self, other: &Self) -> std::cmp::Ordering {
        other.due.cmp(&self.due).then_with(|| other.seq.cmp(&self.seq))
    }
}
