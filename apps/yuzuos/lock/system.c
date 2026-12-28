/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#define _GNU_SOURCE
#include "system.h"
#include <gio/gio.h>
#include <gio/gunixfdlist.h>
#include <gdk/wayland/gdkwayland.h>
#include <wayland-client.h>
#include <unistd.h>
#include "idle.h"

#define LOGIN "org.freedesktop.login1"
#define MANAGER LOGIN ".Manager"
#define PATH "/org/freedesktop/login1"
static GDBusConnection *bus;
static int inhibitor = -1;
static struct ext_idle_notifier_v1 *notifier;
static struct ext_idle_notification_v1 *idle;
static struct wl_seat *seat;

void release_inhibitor(void) {
    if (inhibitor >= 0) close(inhibitor);
    inhibitor = -1;
}

void arm_inhibitor(void) {
    if (inhibitor >= 0) return;
    g_autoptr(GUnixFDList) fds = NULL;
    g_autoptr(GVariant) reply = g_dbus_connection_call_with_unix_fd_list_sync(
        bus, LOGIN, PATH, MANAGER, "Inhibit",
        g_variant_new("(ssss)", "sleep", "YuzuOS", "Seal the session", "delay"),
        G_VARIANT_TYPE("(h)"), G_DBUS_CALL_FLAGS_NONE, 2000, NULL, &fds, NULL, NULL);
    if (reply && fds) {
        gint32 index;
        g_variant_get(reply, "(h)", &index);
        inhibitor = g_unix_fd_list_get(fds, index, NULL);
    }
    if (inhibitor < 0) g_warning("logind delay inhibitor unavailable");
}

static void signal_received(GDBusConnection *connection, const char *sender, const char *path,
                            const char *iface, const char *name, GVariant *body, void *data) {
    if (g_str_equal(name, "Lock")) request_lock();
    if (g_str_equal(name, "Unlock")) {
        /* A session owner can ask logind for Unlock. Require local authentication anyway. */
        g_message("Unlock requested; local authentication required");
    }
    if (g_str_equal(name, "PrepareForSleep")) {
        gboolean asleep;
        g_variant_get(body, "(b)", &asleep);
        prepare_sleep(asleep);
    }
}

void power(const char *command) {
    const char *method = g_str_equal(command, "sleep") ? "Suspend" :
                         g_str_equal(command, "restart") ? "Reboot" :
                         g_str_equal(command, "shut-down") ? "PowerOff" : NULL;
    if (method) g_dbus_connection_call(bus, LOGIN, PATH, MANAGER, method,
        g_variant_new("(b)", FALSE), NULL, 0, 3000, NULL, NULL, NULL);
}

static void global(void *data, struct wl_registry *registry, uint32_t id,
                   const char *interface, uint32_t version) {
    if (g_str_equal(interface, ext_idle_notifier_v1_interface.name) && !notifier)
        notifier = wl_registry_bind(registry, id, &ext_idle_notifier_v1_interface, 1);
}
static void removed(void *data, struct wl_registry *registry, uint32_t id) {
    /* The bound notifier remains alive until the client releases it. */
}
static const struct wl_registry_listener globals = {global, removed};
static void idled(void *data, struct ext_idle_notification_v1 *event) {
    if (event == idle) request_lock();
}
static void resumed(void *data, struct ext_idle_notification_v1 *event) {
    /* Input activity alone never unseals a session. */
}
static const struct ext_idle_notification_v1_listener events = {idled, resumed};
void set_idle(unsigned seconds) {
    if (idle) ext_idle_notification_v1_destroy(idle);
    idle = NULL;
    if (!seconds || seconds > 18000) return;
    if (!notifier || !seat) {
        g_warning("No ext-idle-notify-v1 seat");
        return;
    }
    idle = ext_idle_notifier_v1_get_idle_notification(notifier, seconds * 1000, seat);
    ext_idle_notification_v1_add_listener(idle, &events, NULL);
}

bool watch_system(void) {
    bus = g_bus_get_sync(G_BUS_TYPE_SYSTEM, NULL, NULL);
    if (!bus) return false;
    g_autoptr(GVariant) session = g_dbus_connection_call_sync(bus, LOGIN, PATH, MANAGER,
        "GetSessionByPID", g_variant_new("(u)", (guint32)getpid()), G_VARIANT_TYPE("(o)"),
        0, 2000, NULL, NULL);
    if (!session) return false;
    const char *path;
    g_variant_get(session, "(&o)", &path);
    g_dbus_connection_signal_subscribe(bus, LOGIN, LOGIN ".Session", NULL, path, NULL, 0,
                                       signal_received, NULL, NULL);
    g_dbus_connection_signal_subscribe(bus, LOGIN, MANAGER, "PrepareForSleep", PATH, NULL, 0,
                                       signal_received, NULL, NULL);
    GdkDisplay *display = gdk_display_get_default();
    GdkSeat *active = gdk_display_get_default_seat(display);
    if (active) seat = gdk_wayland_seat_get_wl_seat(active);
    struct wl_display *wl = gdk_wayland_display_get_wl_display(display);
    struct wl_registry *registry = wl_display_get_registry(wl);
    wl_registry_add_listener(registry, &globals, NULL);
    if (wl_display_roundtrip(wl) < 0) return false;
    wl_registry_destroy(registry);
    arm_inhibitor();
    return inhibitor >= 0;
}


/* Probe for the calling uid only. The optional PAM service owns Claim, Verify and Release. */
bool fingerprint_available(void) {
    const char *name = "net.reactivated.Fprint";
    if (access("/etc/pam.d/yuzu-fingerprint", R_OK)) return false;
    g_autoptr(GVariant) device = g_dbus_connection_call_sync(bus, name,
        "/net/reactivated/Fprint/Manager", "net.reactivated.Fprint.Manager", "GetDefaultDevice",
        NULL, G_VARIANT_TYPE("(o)"), 0, 700, NULL, NULL);
    if (!device) return false;
    const char *path;
    g_variant_get(device, "(&o)", &path);
    g_autoptr(GVariant) fingers = g_dbus_connection_call_sync(bus, name,
        path, "net.reactivated.Fprint.Device", "ListEnrolledFingers",
        g_variant_new("(s)", ""), G_VARIANT_TYPE("(as)"), 0, 700, NULL, NULL);
    if (!fingers) return false;
    g_autoptr(GVariant) list = g_variant_get_child_value(fingers, 0);
    return g_variant_n_children(list) > 0;
}
