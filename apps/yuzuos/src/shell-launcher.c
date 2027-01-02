// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
// Lightweight native launcher for YuzuOS Shell so the compositor/shell process owns a dedicated
// executable (`yuzuos-shell`) and kernel process name (`PR_SET_NAME`) instead of appearing as `bun`.

#define _GNU_SOURCE
#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/prctl.h>
#include <unistd.h>

int main(int argc, char **argv) {
    char self[PATH_MAX];
    ssize_t n = readlink("/proc/self/exe", self, sizeof(self) - 1);
    if (n <= 0) {
        perror("yuzuos-shell: readlink");
        return 1;
    }
    self[n] = '\0';

    // Expect `<root>/dist/yuzuos-shell` -> `<root>/src/main.tsx`.
    char *slash = strrchr(self, '/');
    if (slash) *slash = '\0';
    slash = strrchr(self, '/');
    if (slash) *slash = '\0';

    char entry[PATH_MAX];
    int written = snprintf(entry, sizeof(entry), "%s/src/main.tsx", self);
    if (written <= 0 || (size_t)written >= sizeof(entry)) {
        fprintf(stderr, "yuzuos-shell: entry path too long\n");
        return 1;
    }

    const char *bun = getenv("YUZU_BUN");
    if (!bun || !bun[0]) bun = "bun";

    (void)prctl(PR_SET_NAME, "yuzuos-shell", 0, 0, 0);

    char **args = calloc((size_t)argc + 3, sizeof(char *));
    if (!args) {
        perror("yuzuos-shell: calloc");
        return 1;
    }
    args[0] = (char *)"yuzuos-shell";
    args[1] = entry;
    for (int i = 1; i < argc; i++) {
        args[i + 1] = argv[i];
    }
    args[argc + 1] = NULL;

    execvp(bun, args);
    fprintf(stderr, "yuzuos-shell: exec %s failed: %s\n", bun, strerror(errno));
    return 127;
}
