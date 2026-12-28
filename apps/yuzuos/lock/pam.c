/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#define _GNU_SOURCE
#include <security/pam_appl.h>
#include <sys/prctl.h>
#include <sys/mman.h>
#include <pwd.h>
#include <stdbool.h>
#include <string.h>
#include <stdlib.h>
#include <unistd.h>
#include <errno.h>

struct secret {
    char bytes[1025];
    bool used;
};

/* One non-echoing prompt. Refuse interactive stacks that require additional secrets. */
static int answer(int count, const struct pam_message **messages,
                  struct pam_response **out, void *context) {
    struct secret *secret = context;
    if (count < 1 || count > PAM_MAX_NUM_MSG) return PAM_CONV_ERR;
    struct pam_response *responses = calloc(count, sizeof *responses);
    if (!responses) return PAM_BUF_ERR;
    for (int i = 0; i < count; i++) {
        int kind = messages[i]->msg_style;
        if (kind == PAM_TEXT_INFO || kind == PAM_ERROR_MSG) continue;
        if (kind != PAM_PROMPT_ECHO_OFF || secret->used) goto fail;
        secret->used = true;
        responses[i].resp = strdup(secret->bytes);
        explicit_bzero(secret->bytes, sizeof secret->bytes);
        if (!responses[i].resp) goto fail;
    }
    *out = responses; /* Ownership of response strings passes to libpam. */
    return PAM_SUCCESS;
fail:
    for (int i = 0; i < count; i++) {
        if (!responses[i].resp) continue;
        explicit_bzero(responses[i].resp, strlen(responses[i].resp));
        free(responses[i].resp);
    }
    free(responses);
    return PAM_CONV_ERR;
}

int main(int argc, char **argv) {
    bool fingerprint = argc == 2 && !strcmp(argv[1], "finger");
    if (argc != 1 && !fingerprint) return 3;
    if (fingerprint && access("/etc/pam.d/yuzu-fingerprint", R_OK)) return 3;
    struct passwd *owner = getpwuid(getuid());
    if (!owner || geteuid() != getuid() || prctl(PR_SET_DUMPABLE, 0) < 0) return 3;
    struct secret secret = {0};
    size_t n = 0;
    int status = PAM_AUTH_ERR;
    pam_handle_t *pam = NULL;
    struct pam_conv conv = {answer, &secret};
    if (mlock(&secret, sizeof secret) < 0) return 3;
    secret.used = fingerprint;
    while (!fingerprint && n < sizeof secret.bytes) {
        ssize_t len = read(STDIN_FILENO, secret.bytes+n, sizeof secret.bytes-n);
        if (len < 0 && errno == EINTR) continue;
        if (len < 0) goto done;
        if (!len) break;
        n += len;
    }
    close(STDIN_FILENO);
    if (!fingerprint && (!n || n >= sizeof secret.bytes || memchr(secret.bytes, 0, n))) goto done;
    status = pam_start(fingerprint ? "yuzu-fingerprint" : "yuzu-lock", owner->pw_name, &conv, &pam);
    if (status == PAM_SUCCESS) status = pam_authenticate(pam, PAM_DISALLOW_NULL_AUTHTOK);
    if (status == PAM_SUCCESS && !secret.used) status = PAM_AUTH_ERR;
    explicit_bzero(&secret, sizeof secret);
    if (status == PAM_SUCCESS) status = pam_acct_mgmt(pam, 0);
    if (pam) pam_end(pam, status);
done:
    explicit_bzero(&secret, sizeof secret);
    munlock(&secret, sizeof secret);
    if (status == PAM_SUCCESS) return 0;
    if (status == PAM_MAXTRIES) return 2;
    if (status == PAM_PERM_DENIED || status == PAM_ACCT_EXPIRED) return 3;
    return 1;
}

