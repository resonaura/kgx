/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * Unified C99 ABI over the KazumiGX engine: themes, charts (SVG/PNG/RGBA/PDF
 * and realtime streams), fonts, retained UI scenes, and native GPU windows.
 */

#ifndef KGX_H
#define KGX_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define KGX_ABI_VERSION 1u

typedef int32_t kgx_status_t;

enum {
  KGX_OK = 0,
  KGX_ERR_INVALID_ARG = 1,
  KGX_ERR_UNKNOWN_THEME = 2,
  KGX_ERR_RENDER = 3,
  KGX_ERR_WINDOW = 4,
  KGX_ERR_INTERNAL = 5
};

typedef struct kgx_bytes_t {
  uint8_t *data;
  size_t len;
} kgx_bytes_t;

typedef struct kgx_rgba_t {
  uint8_t *data;
  size_t len;
  uint32_t width;
  uint32_t height;
} kgx_rgba_t;

typedef struct kgx_theme kgx_theme_t;
typedef struct kgx_chart kgx_chart_t;
typedef struct kgx_stream kgx_stream_t;
typedef struct kgx_window kgx_window_t;

typedef void (*kgx_event_cb)(const char *event_json, void *user_data);

/* ── Version, Errors & Memory ──────────────────────────────────────────── */

uint32_t kgx_abi_version(void);
const char *kgx_version_string(void);
const char *kgx_last_error(void);
void kgx_clear_error(void);

void kgx_string_free(char *ptr);
void kgx_bytes_free(kgx_bytes_t bytes);
void kgx_rgba_free(kgx_rgba_t rgba);

/* ── Themes ────────────────────────────────────────────────────────────── */

/** Returns a newly allocated JSON array of built-in theme summaries. Free with kgx_string_free. */
char *kgx_theme_list_json(void);

/**
 * Loads a built-in KGX theme.
 * `name` defaults to `"mizu"` when NULL/empty; `appearance` may be `"dark"`, `"light"`, or NULL.
 */
kgx_theme_t *kgx_theme_load(const char *name, const char *appearance);

/** Parses an exported schema-v1 KGX theme JSON payload. */
kgx_theme_t *kgx_theme_from_json(const char *json);

/** Serializes a theme handle back to schema-v1 JSON. Free with kgx_string_free. */
char *kgx_theme_to_json(const kgx_theme_t *theme);

/** Reads a semantic color token as sRGB RGBA. */
kgx_status_t kgx_theme_color_rgba(
    const kgx_theme_t *theme,
    const char *token,
    uint8_t *out_r,
    uint8_t *out_g,
    uint8_t *out_b,
    double *out_a);

void kgx_theme_free(kgx_theme_t *theme);

/* ── Static Charts & Fonts ─────────────────────────────────────────────── */

/** Registers a TrueType/OpenType font buffer for chart PNG/RGBA rasterization. */
kgx_status_t kgx_charts_register_font(const uint8_t *bytes, size_t len);

/** Builds a chart from a declarative JSON spec. `theme == NULL` defaults to Mizu dark. */
kgx_chart_t *kgx_chart_from_json(const char *spec_json, const kgx_theme_t *theme);

char *kgx_chart_render_svg(const kgx_chart_t *chart);
kgx_bytes_t kgx_chart_render_png(const kgx_chart_t *chart, float scale);
kgx_rgba_t kgx_chart_render_rgba(const kgx_chart_t *chart, float scale);
kgx_bytes_t kgx_chart_render_pdf(const kgx_chart_t *chart);
void kgx_chart_free(kgx_chart_t *chart);

/* ── Realtime Streaming Charts ─────────────────────────────────────────── */

/** Creates a fixed-capacity ring-buffer chart. `theme == NULL` defaults to Mizu dark. */
kgx_stream_t *kgx_stream_new(const char *config_json, const kgx_theme_t *theme);

/** Appends `len` samples to `series_idx`. Pass `xs == NULL` for auto-incrementing X values. */
kgx_status_t kgx_stream_push(
    kgx_stream_t *stream,
    size_t series_idx,
    const double *xs,
    const double *ys,
    size_t len);

size_t kgx_stream_len(const kgx_stream_t *stream, size_t series_idx);
kgx_status_t kgx_stream_clear(kgx_stream_t *stream);

char *kgx_stream_render_svg(const kgx_stream_t *stream);
kgx_bytes_t kgx_stream_render_png(const kgx_stream_t *stream, float scale);
kgx_rgba_t kgx_stream_render_rgba(const kgx_stream_t *stream, float scale);
kgx_bytes_t kgx_stream_render_pdf(const kgx_stream_t *stream);
void kgx_stream_free(kgx_stream_t *stream);

/* ── Native Engine Windows, Retained Scene & Fonts ─────────────────────── */

/**
 * Opens a KazumiGX engine window (`options_json` may be NULL for defaults).
 * Pass `headless = true` for offscreen retained-tree testing without an OS GUI window.
 */
kgx_window_t *kgx_window_new(const char *options_json, bool headless);

kgx_status_t kgx_window_set_event_callback(
    kgx_window_t *win,
    kgx_event_cb callback,
    void *user_data);

/** Applies a JSON array of KazumiGX retained-tree mutation tuples. */
kgx_status_t kgx_window_apply_batch(kgx_window_t *win, const char *batch_json);

/** Uploads straight RGBA8 pixels directly to an `img` element's GPU texture. */
kgx_status_t kgx_window_set_image_rgba(
    kgx_window_t *win,
    uint64_t element_id,
    uint32_t width,
    uint32_t height,
    const uint8_t *rgba,
    size_t len);

/** Uploads encoded PNG/JPEG/WebP image bytes to an `img` element. */
kgx_status_t kgx_window_set_image_encoded(
    kgx_window_t *win,
    uint64_t element_id,
    const uint8_t *bytes,
    size_t len);

/** Registers a TrueType/OpenType font buffer with the window's platform text system. */
kgx_status_t kgx_window_register_font(kgx_window_t *win, const uint8_t *bytes, size_t len);

/** Returns a JSON array of available font family names. Free with kgx_string_free. */
char *kgx_window_list_fonts_json(const kgx_window_t *win);

/** Returns all text currently present in the retained tree as a JSON array. Free with kgx_string_free. */
char *kgx_window_get_text_json(const kgx_window_t *win);

/** Pumps one frame/event tick. Returns 1 while running, 0 after close, <0 on error. */
int32_t kgx_window_tick(kgx_window_t *win);

kgx_status_t kgx_window_get_size(const kgx_window_t *win, double *out_width, double *out_height);
kgx_status_t kgx_window_set_title(kgx_window_t *win, const char *title);
kgx_status_t kgx_window_activate(kgx_window_t *win);
void kgx_window_stop_headless(kgx_window_t *win);
/** Releases the renderer and its owned window. Native macOS lifecycle calls must run
 * on the application thread; disposal deferred from an event update completes on a later tick.
 * Do not free a handle while a call using that same handle is in progress.
 */
void kgx_window_free(kgx_window_t *win);

#ifdef __cplusplus
}
#endif

#endif /* KGX_H */
