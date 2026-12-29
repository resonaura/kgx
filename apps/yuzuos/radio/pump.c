/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#include "pump.h"
#include <errno.h>
#include <poll.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

static int write_all(int to, const uint8_t *bytes, size_t length) {
    while (length > 0) {
        ssize_t sent = write(to, bytes, length);
        if (sent < 0 && errno == EINTR) continue;
        if (sent <= 0) return -1;
        bytes += sent;
        length -= (size_t)sent;
    }
    return 0;
}

int pump_message(int out, const uint8_t *bytes, size_t length) {
    uint8_t head[2] = {(uint8_t)(length >> 8), (uint8_t)(length & 0xff)};
    if (length > PUMP_MOST || write_all(out, head, sizeof head) != 0) return -1;
    return write_all(out, bytes, length);
}

int pump(int line, int in, int out) {
    static uint8_t heard[PUMP_MOST];
    static uint8_t given[PUMP_MOST + 2];
    size_t held = 0;
    struct pollfd ends[2] = {{.fd = line, .events = POLLIN}, {.fd = in, .events = POLLIN}};
    for (;;) {
        if (poll(ends, 2, -1) < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        if (ends[0].revents != 0) {
            ssize_t size = recv(line, heard, sizeof heard, 0);
            if (size < 0 && errno != EINTR) return -1;
            if (size == 0) return 0;
            if (size > 0 && pump_message(out, heard, (size_t)size) != 0) return -1;
        }
        if (ends[1].revents != 0) {
            ssize_t size = read(in, given + held, sizeof given - held);
            if (size < 0 && errno != EINTR) return -1;
            if (size == 0) return 0;
            if (size > 0) held += (size_t)size;
            /* Each message goes in one call, so that it stays one packet. */
            while (held >= 2) {
                size_t length = ((size_t)given[0] << 8) | given[1];
                if (held < length + 2) break;
                if (length > 0 && send(line, given + 2, length, 0) != (ssize_t)length) return -1;
                held -= length + 2;
                memmove(given, given + 2 + length, held);
            }
        }
    }
}
