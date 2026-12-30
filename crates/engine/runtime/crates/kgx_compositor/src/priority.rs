// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.

//! The band of the threads that a hand feels: the one that hears the input and draws the screen,
//! and the one that hears the programs. No other work of the computer comes before them.

use std::time::{Duration, Instant};

/// The least of the real time priorities: the sound, which has a higher one, still comes first.
const INTERACTIVE: libc::c_int = 1;
/// Where real time is not allowed, the thread goes before the others by this much.
const NICE: libc::c_int = -12;

/// How often it is looked whether the band is still ours.
const LOOK: Duration = Duration::from_secs(2);

/// Holds the calling thread in the band: a service that sorts the processes of the computer by
/// their names (such as `ananicy`) puts it back among the others a while after the start.
pub(crate) struct Held(Option<Instant>);

impl Held {
    pub(crate) fn new() -> Self {
        Self(None)
    }

    pub(crate) fn keep(&mut self) {
        if self.0.is_some_and(|at| at.elapsed() < LOOK) {
            return;
        }
        self.0 = Some(Instant::now());
        // SAFETY: zero is the calling thread.
        let now = unsafe { libc::sched_getscheduler(0) };
        if now & !libc::SCHED_RESET_ON_FORK != libc::SCHED_RR {
            interactive();
        }
    }
}

/// Puts the calling thread in front of all that is not interactive. What it starts is not in front.
/// The kernel keeps a twentieth of every second for the others, so a loop here stops nothing.
pub(crate) fn interactive() {
    let how = libc::sched_param { sched_priority: INTERACTIVE };
    // SAFETY: zero is the calling thread, and the parameter lives through the call.
    let set = unsafe {
        libc::sched_setscheduler(0, libc::SCHED_RR | libc::SCHED_RESET_ON_FORK, &how)
    };
    if set == 0 {
        return;
    }
    let refused = std::io::Error::last_os_error();
    // SAFETY: plain numbers; on Linux zero is the calling thread alone.
    if unsafe { libc::setpriority(libc::PRIO_PROCESS, 0, NICE) } != 0 {
        log::info!("the thread keeps its usual priority: {refused}");
    }
}
