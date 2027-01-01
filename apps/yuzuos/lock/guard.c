/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#define _GNU_SOURCE
#include "state.h"
#include "system.h"
#include <gtk4-session-lock.h>
#include <gtk/gtk.h>
#include <gdk/wayland/gdkwayland.h>
#include <webkit/webkit.h>
#include <glib-unix.h>
#include <stdio.h>
#include <sys/prctl.h>
#include <unistd.h>

/* Only the ext-session-lock role is ever assigned. No xdg_toplevel fallback. */
struct output {
    GdkMonitor *monitor;
    GtkWindow *window;
    WebKitWebView *view;
    gulong invalidated;
};
static struct lock_state state;
static GtkSessionLockInstance *session;
static GList *outputs;
static char *config, *script, *worker;
static GSubprocess *attempt, *reader;
static bool sensor;
static unsigned long finger_id;
static unsigned long serial;
static gint64 blocked_until;
static bool detached;
static void render(struct output *output);

static bool primary(struct output *o) {
    return outputs && outputs->data == o;
}

static void stop_reader(void) {
    if (reader) {
        g_subprocess_force_exit(reader);
        g_clear_object(&reader);
    }
}

static void cancel(void) {
    stop_reader();
    lock_revoke(&state);
    if (attempt) {
        g_subprocess_force_exit(attempt);
        g_clear_object(&attempt);
    }
}

static void report_result(unsigned long serial, int code) {
    if (!outputs) return;
    struct output *o = outputs->data;
    g_autofree char *js = g_strdup_printf("window.pamReply(%lu,%d)", serial, code);
    webkit_web_view_evaluate_javascript(o->view, js, -1, NULL, NULL, NULL, NULL, NULL);
}

static void reply(int code) {
    report_result(serial, code);
}

static gboolean finish(void *unused) {
    if (may_unlock(&state)) {
        lock_revoke(&state);
        gtk_session_lock_instance_unlock(session);
    }
    return G_SOURCE_REMOVE;
}

static void checked(GObject *source, GAsyncResult *res, gpointer context) {
    GSubprocess *process = G_SUBPROCESS(source);
    bool ok = g_subprocess_wait_finish(process, res, NULL);
    if (process != attempt) return;
    int code = ok && g_subprocess_get_if_exited(process) ? g_subprocess_get_exit_status(process) : 1;
    g_clear_object(&attempt);
    if (!code && approve(&state, (unsigned long)context)) {
        stop_reader();
        state.password_seen = true;
        reply(0);
        g_timeout_add(500, finish, NULL);
    } else {
        if (code == 2 || code == 3) {
            stop_reader();
            state.failed_reads = 3;
        }
        blocked_until = g_get_monotonic_time() + (code == 2 ? 60 : 1) * G_USEC_PER_SEC;
        reply(code ? code : 1);
    }
}

static void scanned(GObject *source, GAsyncResult *res, gpointer context) {
    GSubprocess *process = G_SUBPROCESS(source);
    bool ok = g_subprocess_wait_finish(process, res, NULL);
    if (reader != process) return;
    g_clear_object(&reader);
    if (ok && g_subprocess_get_successful(process) && allow_reader(&state) &&
        approve(&state, (unsigned long)context)) {
        if (attempt) {
            g_subprocess_force_exit(attempt);
            g_clear_object(&attempt);
        }
        report_result(finger_id, 0);
        g_timeout_add(500, finish, NULL);
    } else {
        state.failed_reads++;
        report_result(finger_id, 1);
    }
}

static void scan(unsigned long id) {
    if (!sensor || reader || !allow_reader(&state)) {
        report_result(id, 3);
        return;
    }
    finger_id = id;
    GSubprocessLauncher *launcher = g_subprocess_launcher_new(
        G_SUBPROCESS_FLAGS_STDOUT_SILENCE | G_SUBPROCESS_FLAGS_STDERR_SILENCE);
    char *env[] = {"PATH=/usr/bin:/bin", NULL};
    g_subprocess_launcher_set_environ(launcher, env);
    reader = g_subprocess_launcher_spawn(launcher, NULL, worker, "finger", NULL);
    g_object_unref(launcher);
    if (reader) g_subprocess_wait_async(reader, NULL, scanned, (gpointer)state.epoch);
    else report_result(id, 3);
}

static void verify(unsigned long id, char *password) {
    if (attempt || state.approved || state.sleeping || !state.locked) return;
    serial = id;
    if (g_get_monotonic_time() < blocked_until) {
        reply(1);
        return;
    }
    GSubprocessLauncher *launcher = g_subprocess_launcher_new(G_SUBPROCESS_FLAGS_STDIN_PIPE |
        G_SUBPROCESS_FLAGS_STDOUT_SILENCE | G_SUBPROCESS_FLAGS_STDERR_SILENCE);
    char *env[] = {"PATH=/usr/bin:/bin", NULL};
    g_subprocess_launcher_set_environ(launcher, env);
    attempt = g_subprocess_launcher_spawn(launcher, NULL, worker, NULL);
    g_object_unref(launcher);
    if (!attempt) { reply(3); return; }
    GOutputStream *pipe = g_subprocess_get_stdin_pipe(attempt);
    size_t length = strlen(password);
    if (!length || length > 1024 ||
        !g_output_stream_write_all(pipe, password, length, NULL, NULL, NULL) ||
        !g_output_stream_close(pipe, NULL, NULL)) {
        cancel();
        reply(1);
        return;
    }
    g_subprocess_wait_async(attempt, NULL, checked, (gpointer)state.epoch);
}

static void message(WebKitUserContentManager *manager, JSCValue *value, struct output *o) {
    if (!primary(o) || !state.locked || !jsc_value_is_string(value)) return;
    g_autofree char *text = jsc_value_to_string(value);
    if (!text) return;
    size_t length = strlen(text);
    if (g_str_has_prefix(text, "verify ")) {
        char *end;
        unsigned long id = strtoul(text+7, &end, 10);
        if (id && *end == ' ') verify(id, end+1);
    } else if (g_str_has_prefix(text, "finger ")) {
        scan(strtoul(text+7, NULL, 10));
    } else if (g_str_has_prefix(text, "cancel ")) {
        unsigned long id = strtoul(text+7, NULL, 10);
        if (reader && id == finger_id) stop_reader();
        if (attempt && id == serial) {
            g_subprocess_force_exit(attempt);
            g_clear_object(&attempt);
        }
    } else if (g_str_equal(text, "transition-ended")) {
        finish(NULL); /* Requires a server-side PAM grant for this exact lock. */
    } else power(text);
    explicit_bzero(text, length);
}

static void crashed(WebKitWebView *view, WebKitWebProcessTerminationReason why, struct output *o) {
    if (primary(o)) cancel();
    if (state.locked) render(o);
}

static gboolean suppress_menu(WebKitWebView *view, WebKitContextMenu *menu, WebKitHitTestResult *hit, gpointer data) {
    return TRUE;
}

static void render(struct output *o) {
    if (o->view) {
        g_signal_handlers_disconnect_by_data(o->view, o);
        g_signal_handlers_disconnect_by_data(webkit_web_view_get_user_content_manager(o->view), o);
    }
    WebKitUserContentManager *manager = webkit_user_content_manager_new();
    if (primary(o)) {
        g_signal_connect(manager, "script-message-received::guard", G_CALLBACK(message), o);
        webkit_user_content_manager_register_script_message_handler(manager, "guard", NULL);
    }
    g_autofree char *boot = g_strdup_printf(
        "window.yuzuLock=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob('%s'),c=>c.charCodeAt(0))));"
        "window.yuzuLock.primary=%s;window.yuzuLock.fingerprint=%s;\n%s", config,
        primary(o) ? "true" : "false", sensor && allow_reader(&state) ? "true" : "false", script);
    WebKitUserScript *code = webkit_user_script_new(boot, WEBKIT_USER_CONTENT_INJECT_TOP_FRAME,
                                                    WEBKIT_USER_SCRIPT_INJECT_AT_DOCUMENT_END, NULL, NULL);
    webkit_user_content_manager_add_script(manager, code);
    webkit_user_script_unref(code);
    WebKitNetworkSession *network = webkit_network_session_new_ephemeral();
    o->view = g_object_new(WEBKIT_TYPE_WEB_VIEW, "user-content-manager", manager, "network-session", network, NULL);
    g_object_unref(network);
    g_object_unref(manager);
    webkit_web_view_set_zoom_level(o->view, 1.0);
    g_signal_connect(o->view, "web-process-terminated", G_CALLBACK(crashed), o);
    g_signal_connect(o->view, "context-menu", G_CALLBACK(suppress_menu), NULL);
    gtk_window_set_child(o->window, GTK_WIDGET(o->view));
    webkit_web_view_load_html(o->view,
        "<!doctype html><meta charset=utf-8>"
        "<meta name=viewport content='width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no'>"
        "<meta http-equiv=Content-Security-Policy "
        "content=\"default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">"
        "<style>html,body{margin:0;width:100vw;height:100vh;background:#121820;overflow:hidden}</style>"
        "<body>", NULL);
    if (primary(o)) gtk_widget_grab_focus(GTK_WIDGET(o->view));
}

static void dispose_output(struct output *o) {
    if (o->view) {
        g_signal_handlers_disconnect_by_data(o->view, o);
        g_signal_handlers_disconnect_by_data(webkit_web_view_get_user_content_manager(o->view), o);
    }
    g_signal_handler_disconnect(o->monitor, o->invalidated);
    g_object_unref(o->monitor);
    gtk_window_destroy(o->window);
    g_object_unref(o->window);
    g_free(o);
}

static void unplug(GdkMonitor *monitor, struct output *o) {
    bool promote = primary(o);
    if (promote) cancel();
    outputs = g_list_remove(outputs, o);
    dispose_output(o);
    if (promote && outputs && state.locked) render(outputs->data);
}

static void monitor(GtkSessionLockInstance *lock, GdkMonitor *display, void *unused) {
    struct output *o = g_new0(struct output, 1);
    o->monitor = g_object_ref(display);
    o->window = g_object_ref(GTK_WINDOW(gtk_window_new()));
    o->invalidated = g_signal_connect(display, "invalidate", G_CALLBACK(unplug), o);
    outputs = g_list_append(outputs, o);
    gtk_session_lock_instance_assign_window_to_monitor(lock, o->window, display);
    if (state.locked) render(o);
}

static void locked(GtkSessionLockInstance *lock, void *unused) {
    if (!confirm_lock(&state)) return;
    release_inhibitor();
    for (GList *i = outputs; i; i = i->next) render(i->data);
}

static void ended(GtkSessionLockInstance *lock, void *unused) {
    cancel();
    state.locked = state.requested = false;
    g_list_free_full(outputs, (GDestroyNotify)dispose_output);
    outputs = NULL;
    if (detached) exit(0);
    arm_inhibitor();
}

static void failed(GtkSessionLockInstance *lock, void *unused) {
    g_warning("Compositor refused session lock");
    ended(lock, unused);
}

void request_lock(void) {
    if (begin_lock(&state)) gtk_session_lock_instance_lock(session);
}

void prepare_sleep(bool sleeping) {
    state.sleeping = sleeping;
    cancel();
    if (sleeping) {
        request_lock();
        if (state.locked) release_inhibitor();
    } else if (!state.locked) arm_inhibitor();
    else if (outputs) render(outputs->data);
}

static gboolean command(GIOChannel *input, GIOCondition flags, void *unused) {
    g_autofree char *line = NULL;
    GIOStatus status = g_io_channel_read_line(input, &line, NULL, NULL, NULL);
    if (status == G_IO_STATUS_AGAIN) return G_SOURCE_CONTINUE;
    if (status != G_IO_STATUS_NORMAL) {
        if (!state.requested) exit(0);
        detached = true;
        return G_SOURCE_REMOVE;
    }
    g_strchomp(line);
    if (g_str_equal(line, "lock")) request_lock();
    if (g_str_has_prefix(line, "idle ")) set_idle(strtoul(line+5, NULL, 10));
    if (g_str_has_prefix(line, "config ") && strspn(line+7,
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=") == strlen(line+7)) {
        g_free(config);
        config = g_strdup(line+7);
    }
    return G_SOURCE_CONTINUE;
}

int main(int argc, char **argv) {
    if (argc != 3 || access(argv[1], X_OK) || access("/etc/pam.d/yuzu-lock", R_OK) ||
        !g_file_get_contents(argv[2], &script, NULL, NULL)) return 1;
    worker = argv[1];
    gdk_set_allowed_backends("wayland");
    if (!gtk_init_check() || !gtk_session_lock_is_supported()) return 2;
    if (prctl(PR_SET_DUMPABLE, 0) < 0) return 3;
    char *initial = NULL;
    size_t capacity = 0;
    if (getline(&initial, &capacity, stdin) < 0 || !g_str_has_prefix(initial, "config ")) return 5;
    config = g_strdup(g_strchomp(initial + 7));
    free(initial);
    if (strspn(config, "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=") != strlen(config)) return 6;
    session = gtk_session_lock_instance_new();
    g_signal_connect(session, "locked", G_CALLBACK(locked), NULL);
    g_signal_connect(session, "unlocked", G_CALLBACK(ended), NULL);
    g_signal_connect(session, "failed", G_CALLBACK(failed), NULL);
    g_signal_connect(session, "monitor", G_CALLBACK(monitor), NULL);
    if (!watch_system()) return 4;
    sensor = fingerprint_available();
    GIOChannel *input = g_io_channel_unix_new(STDIN_FILENO);
    g_io_channel_set_flags(input, G_IO_FLAG_NONBLOCK, NULL);
    g_io_add_watch(input, G_IO_IN | G_IO_HUP | G_IO_ERR, command, NULL);
    puts("ready");
    fflush(stdout);
    g_main_loop_run(g_main_loop_new(NULL, FALSE));
    return 0;
}

