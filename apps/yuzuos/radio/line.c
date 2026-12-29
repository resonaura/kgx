/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

/*
 * A line to a Bluetooth device, for a program that can open no such socket itself.
 *
 *   line l2cap 02:00:5E:00:00:01 4097
 *   line rfcomm 02:00:5E:00:00:01 9
 *
 * Each message goes as its length in two bytes, the high one first, and its bytes, the same way in
 * and out. An empty message says that the device has answered. The end of the input ends the line.
 */

#define _GNU_SOURCE
#include "pump.h"
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#ifndef __linux__
#error "Only Linux has these sockets"
#endif

/* The numbers of the kernel, so that no library of BlueZ is needed to build this. */
#define BT_L2CAP 0
#define BT_RFCOMM 3
#define WAIT_SECONDS 8

struct l2cap_address {
    sa_family_t family;
    uint16_t psm;
    uint8_t device[6];
    uint16_t cid;
    uint8_t type;
};
struct rfcomm_address {
    sa_family_t family;
    uint8_t device[6];
    uint8_t channel;
};

/* The lowest byte of an address comes first in the kernel, and last for a person. */
static int read_address(const char *text, uint8_t device[6]) {
    unsigned int part[6];
    char rest;
    if (sscanf(text, "%2x:%2x:%2x:%2x:%2x:%2x%c", &part[5], &part[4], &part[3], &part[2], &part[1],
               &part[0], &rest) != 6)
        return -1;
    for (int i = 0; i < 6; i++) device[i] = (uint8_t)part[i];
    return 0;
}

static int fail(const char *what) {
    fprintf(stderr, "%s: %s\n", what, strerror(errno));
    return 1;
}

int main(int count, char **given) {
    if (count != 4) {
        fprintf(stderr, "line l2cap|rfcomm ADDRESS PORT\n");
        return 2;
    }
    int packets = strcmp(given[1], "l2cap") == 0;
    if (!packets && strcmp(given[1], "rfcomm") != 0) return 2;
    uint8_t device[6];
    char *end;
    long port = strtol(given[3], &end, 10);
    if (read_address(given[2], device) != 0 || *end != '\0') return 2;
    if (port < 1 || port > (packets ? 0xffff : 30)) return 2;

    int line = socket(AF_BLUETOOTH, (packets ? SOCK_SEQPACKET : SOCK_STREAM) | SOCK_CLOEXEC,
                      packets ? BT_L2CAP : BT_RFCOMM);
    if (line < 0) return fail("socket");
    struct timeval wait = {.tv_sec = WAIT_SECONDS};
    setsockopt(line, SOL_SOCKET, SO_SNDTIMEO, &wait, sizeof wait);

    int joined;
    if (packets) {
        struct l2cap_address to = {.family = AF_BLUETOOTH};
        /* The kernel wants the number with its low byte first on every computer. */
        uint8_t low_first[2] = {(uint8_t)(port & 0xff), (uint8_t)(port >> 8)};
        memcpy(&to.psm, low_first, sizeof low_first);
        memcpy(to.device, device, sizeof device);
        joined = connect(line, (struct sockaddr *)&to, sizeof to);
    } else {
        struct rfcomm_address to = {.family = AF_BLUETOOTH, .channel = (uint8_t)port};
        memcpy(to.device, device, sizeof device);
        joined = connect(line, (struct sockaddr *)&to, sizeof to);
    }
    if (joined != 0) return fail("connect");
    if (pump_message(STDOUT_FILENO, NULL, 0) != 0) return fail("output");
    return pump(line, STDIN_FILENO, STDOUT_FILENO) == 0 ? 0 : fail("line");
}
