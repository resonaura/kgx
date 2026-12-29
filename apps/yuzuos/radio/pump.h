/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#ifndef YUZU_PUMP_H
#define YUZU_PUMP_H

#include <stddef.h>
#include <stdint.h>

/* The longest message: what the length in two bytes can say. */
#define PUMP_MOST 0xffff

/* Writes one message with its length before it. */
int pump_message(int out, const uint8_t *bytes, size_t length);
/* Carries messages between the line and the two ends of the program until one of them ends. */
int pump(int line, int in, int out);

#endif
