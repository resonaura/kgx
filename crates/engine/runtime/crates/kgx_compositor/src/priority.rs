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
/// A turn of the loop that took longer is told of: the screen stood still meanwhile.
const STILL: Duration = Duration::from_millis(400);

/// Holds the calling thread in the band: a service that sorts the processes of the computer by
/// their names (such as `ananicy`) puts it back among the others a while after the start, and the
/// scheduler of the computer may be changed at any time.
pub(crate) struct Held {
    looked: Option<Instant>,
    turn: Turn,
}

impl Held {
    pub(crate) fn new() -> Self {
        Self { looked: None, turn: Turn::now() }
    }

    /// Belongs to the end of each turn of the loop.
    pub(crate) fn keep(&mut self) {
        let turn = Turn::now();
        if let Some(told) = turn.since(&self.turn) {
            log::warn!("{told}");
        }
        self.turn = turn;
        self.look();
    }

    /// The same for a thread that waits for others, where standing still says nothing.
    pub(crate) fn look(&mut self) {
        if self.looked.is_some_and(|at| at.elapsed() < LOOK) {
            return;
        }
        self.looked = Some(Instant::now());
        interactive();
    }
}

/// Where the thread was at the end of a turn, and how much of the processor it had until then.
struct Turn {
    at: Instant,
    own: Duration,
    system: Duration,
}

impl Turn {
    fn now() -> Self {
        // SAFETY: plain numbers, which the call fills.
        let usage = unsafe {
            let mut usage = std::mem::zeroed::<libc::rusage>();
            #[cfg(target_os = "linux")]
            libc::getrusage(libc::RUSAGE_THREAD, &mut usage);
            #[cfg(not(target_os = "linux"))]
            libc::getrusage(libc::RUSAGE_SELF, &mut usage);
            usage
        };
        let time = |of: libc::timeval| {
            Duration::new(
                u64::try_from(of.tv_sec).unwrap_or(0),
                u32::try_from(of.tv_usec).unwrap_or(0) * 1000,
            )
        };
        Self { at: Instant::now(), own: time(usage.ru_utime), system: time(usage.ru_stime) }
    }

    fn since(&self, before: &Self) -> Option<String> {
        let took = self.at.duration_since(before.at);
        (took > STILL).then(|| {
            format!(
                "the screen stood still for {} ms: {} ms of own work, {} ms in the kernel",
                took.as_millis(),
                self.own.saturating_sub(before.own).as_millis(),
                self.system.saturating_sub(before.system).as_millis(),
            )
        })
    }
}

/// Whether a scheduler of `sched_ext` (such as `scx_lavd`) runs. The kernel keeps a part of every
/// second for the usual threads beside those of real time, but not for the threads of such a
/// scheduler. The driver of the graphics card has its workers among them, bound to one processor:
/// a thread of real time there would wait for a worker that never gets its turn.
fn has_other_scheduler() -> bool {
    std::fs::read_to_string("/sys/kernel/sched_ext/state")
        .is_ok_and(|state| state.trim() == "enabled")
}

/// Puts the calling thread in front of all that is not interactive. What it starts is not in front.
fn interactive() {
    // SAFETY: zero is the calling thread.
    let now = unsafe { libc::sched_getscheduler(0) };
    let real = now & !libc::SCHED_RESET_ON_FORK == libc::SCHED_RR;
    if has_other_scheduler() {
        if real {
            let how = libc::sched_param { sched_priority: 0 };
            // SAFETY: zero is the calling thread, and the parameter lives through the call.
            unsafe { libc::sched_setscheduler(0, libc::SCHED_OTHER | libc::SCHED_RESET_ON_FORK, &how) };
        }
        return before_others();
    }
    if real {
        return;
    }
    let how = libc::sched_param { sched_priority: INTERACTIVE };
    // SAFETY: as above.
    let set = unsafe { libc::sched_setscheduler(0, libc::SCHED_RR | libc::SCHED_RESET_ON_FORK, &how) };
    if set != 0 {
        before_others();
    }
}

fn before_others() {
    // SAFETY: plain numbers; on Linux zero is the calling thread alone.
    unsafe {
        if libc::getpriority(libc::PRIO_PROCESS, 0) == NICE {
            return;
        }
        if libc::setpriority(libc::PRIO_PROCESS, 0, NICE) != 0 {
            let refused = std::io::Error::last_os_error();
            log::info!("the thread keeps its usual priority: {refused}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn turn(at: Instant, own: u64, system: u64) -> Turn {
        Turn { at, own: Duration::from_millis(own), system: Duration::from_millis(system) }
    }

    #[test]
    fn only_a_long_turn_is_told_of_with_what_took_the_time() {
        let start = Instant::now();
        let before = turn(start, 100, 10);
        let soon = turn(start + Duration::from_millis(50), 120, 12);
        assert_eq!(soon.since(&before), None);
        let late = turn(start + Duration::from_millis(900), 150, 810);
        assert_eq!(
            late.since(&before).as_deref(),
            Some("the screen stood still for 900 ms: 50 ms of own work, 800 ms in the kernel")
        );
    }
}
