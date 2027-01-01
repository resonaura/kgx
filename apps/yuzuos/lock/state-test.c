/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#include "state.h"
#include <assert.h>

int main(void) {
    struct lock_state state = {0};
    assert(!may_unlock(&state));
    assert(!confirm_lock(&state));
    assert(begin_lock(&state));
    assert(!begin_lock(&state));
    assert(!approve(&state, state.epoch));
    assert(confirm_lock(&state));
    assert(!confirm_lock(&state));
    assert(!allow_reader(&state));
    state.password_seen = true;
    assert(allow_reader(&state));
    state.failed_reads = 3;
    assert(!allow_reader(&state));
    state.failed_reads = 0;
    unsigned long old = state.epoch;
    lock_revoke(&state);
    assert(!approve(&state, old));
    state.sleeping = true;
    assert(!allow_reader(&state));
    assert(!approve(&state, state.epoch));
    state.sleeping = false;
    assert(approve(&state, state.epoch));
    assert(!approve(&state, state.epoch));
    assert(may_unlock(&state));
    assert(!allow_reader(&state));
    lock_revoke(&state);
    assert(!may_unlock(&state));
}

