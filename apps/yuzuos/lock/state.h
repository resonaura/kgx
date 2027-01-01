/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#pragma once
#include <stdbool.h>

/* Transition authority stays with the process holding the Wayland session lock. */
struct lock_state {
    bool requested, locked, approved, sleeping;
    unsigned long epoch;
    bool password_seen;
    unsigned failed_reads;
};

static inline bool begin_lock(struct lock_state *s) {
    if (s->requested || s->locked) return false;
    s->requested = true;
    s->failed_reads = 0;
    s->approved = false;
    s->epoch++;
    return true;
}

static inline bool confirm_lock(struct lock_state *s) {
    if (!s->requested || s->locked) return false;
    s->locked = true;
    return true;
}

static inline void lock_revoke(struct lock_state *s) {
    s->epoch++;
    s->approved = false;
}

static inline bool approve(struct lock_state *s, unsigned long epoch) {
    if (!s->locked || s->sleeping || s->epoch != epoch || s->approved) return false;
    s->approved = true;
    return true;
}

static inline bool may_unlock(const struct lock_state *s) {
    return s->locked && s->approved && !s->sleeping;
}


static inline bool allow_reader(const struct lock_state *s) {
    return s->locked && !s->approved && !s->sleeping && s->password_seen && s->failed_reads < 3;
}
