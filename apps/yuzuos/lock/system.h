/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#pragma once
#include <stdbool.h>
void request_lock(void);
void prepare_sleep(bool sleeping);
void arm_inhibitor(void);
void release_inhibitor(void);
bool watch_system(void);
void set_idle(unsigned seconds);
void power(const char *command);

bool fingerprint_available(void);
