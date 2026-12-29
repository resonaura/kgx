/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/* Carries messages through a pair of sockets that stands for the device. */
#include "pump.h"
#include <pthread.h>
#include <stdio.h>
#include <string.h>
#include <sys/socket.h>
#include <unistd.h>

#define CHECK(what)                                                                                \
    do {                                                                                           \
        if (!(what)) {                                                                             \
            fprintf(stderr, "%d: %s\n", __LINE__, #what);                                          \
            return 1;                                                                              \
        }                                                                                          \
    } while (0)

static int radio[2], in[2], out[2];

static void *run(void *result) {
    *(int *)result = pump(radio[0], in[0], out[1]);
    close(out[1]);
    return NULL;
}

int main(void) {
    int result = 7;
    uint8_t got[64];
    pthread_t worker;
    CHECK(socketpair(AF_UNIX, SOCK_DGRAM, 0, radio) == 0);
    CHECK(pipe(in) == 0 && pipe(out) == 0);
    CHECK(pthread_create(&worker, NULL, run, &result) == 0);

    /* Two messages in one write are two packets, and one in pieces is one. */
    CHECK(write(in[1], "\0\3abc\0\2d", 8) == 8);
    CHECK(recv(radio[1], got, sizeof got, 0) == 3 && memcmp(got, "abc", 3) == 0);
    CHECK(write(in[1], "e\0\0\0\1f", 6) == 6);
    CHECK(recv(radio[1], got, sizeof got, 0) == 2 && memcmp(got, "de", 2) == 0);
    CHECK(recv(radio[1], got, sizeof got, 0) == 1 && got[0] == 'f');

    CHECK(send(radio[1], "hello", 5, 0) == 5);
    size_t held = 0;
    while (held < 7) {
        ssize_t size = read(out[0], got + held, 7 - held);
        CHECK(size > 0);
        held += (size_t)size;
    }
    CHECK(memcmp(got, "\0\5hello", 7) == 0);

    CHECK(pump_message(out[1], NULL, PUMP_MOST + 1) != 0);
    close(in[1]);
    CHECK(pthread_join(worker, NULL) == 0 && result == 0);
    return 0;
}
