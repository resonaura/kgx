/* SPDX-License-Identifier: Apache-2.0. */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "kgx.h"

static void on_window_event(const char *event_json, void *user_data) {
  int *count = (int *)user_data;
  if (count && event_json) {
    (*count)++;
  }
}

static void check_status(kgx_status_t status, const char *ctx) {
  if (status != KGX_OK) {
    fprintf(stderr, "%s: %s\n", ctx, kgx_last_error() ? kgx_last_error() : "unknown error");
    exit(1);
  }
}

int main(void) {
  kgx_theme_t *dark = kgx_theme_load("mizu", "dark");
  kgx_theme_t *light = kgx_theme_load("aero", "light");
  if (!dark || !light) {
    fprintf(stderr, "Failed to load built-in themes\n");
    return 1;
  }

  uint8_t r = 0, g = 0, b = 0;
  double a = 0.0;
  check_status(kgx_theme_color_rgba(light, "background", &r, &g, &b, &a), "theme color");

  const char *chart_spec =
      "{\"kind\":\"bar\",\"width\":320,\"height\":180,\"title\":\"C99 Composition Chart\","
      "\"categories\":[\"Q1\",\"Q2\",\"Q3\"],\"series\":[{\"name\":\"rps\",\"y\":[140,210,260]}]}";
  kgx_chart_t *chart = kgx_chart_from_json(chart_spec, light);
  if (!chart) {
    fprintf(stderr, "kgx_chart_from_json failed: %s\n", kgx_last_error());
    return 1;
  }
  kgx_rgba_t rgba = kgx_chart_render_rgba(chart, 1.0f);

  kgx_window_t *win = kgx_window_new("{\"title\":\"C99 Host Example\",\"width\":640,\"height\":420}", true);
  if (!win) {
    fprintf(stderr, "kgx_window_new failed\n");
    return 1;
  }

  int event_count = 0;
  check_status(kgx_window_set_event_callback(win, on_window_event, &event_count), "set callback");

  const char *batch =
      "["
      "[\"createElement\",1,\"div\"],"
      "[\"setStyle\",1,{\"display\":\"flex\",\"flexDirection\":\"column\",\"gap\":10,\"padding\":16}],"
      "[\"createElement\",2,\"text\"],"
      "[\"setText\",2,\"KazumiGX C99 Panel (Theme: mizu/dark)\"],"
      "[\"createElement\",3,\"div\"],"
      "[\"setEventListener\",3,\"click\",true],"
      "[\"createElement\",4,\"text\"],"
      "[\"setText\",4,\"Switch Theme\"],"
      "[\"appendChild\",3,4],"
      "[\"createElement\",5,\"img\"],"
      "[\"setStyle\",5,{\"width\":320,\"height\":180}],"
      "[\"appendChild\",1,2],"
      "[\"appendChild\",1,3],"
      "[\"appendChild\",1,5],"
      "[\"setRoot\",1]"
      "]";
  check_status(kgx_window_apply_batch(win, batch), "apply initial batch");
  check_status(kgx_window_set_image_rgba(win, 5, rgba.width, rgba.height, rgba.data, rgba.len), "upload image");

  // Simulate reactive state update (switching displayed theme label).
  const char *update = "[[\"setText\",2,\"KazumiGX C99 Panel (Theme: aero/light)\"]]";
  check_status(kgx_window_apply_batch(win, update), "apply state update");
  kgx_window_tick(win);

  char *texts = kgx_window_get_text_json(win);
  if (!texts || strstr(texts, "aero/light") == NULL) {
    fprintf(stderr, "Expected updated text in retained tree\n");
    return 1;
  }
  printf("C99 composition verified: %s (chart=%ux%u)\n", texts, rgba.width, rgba.height);

  kgx_string_free(texts);
  kgx_rgba_free(rgba);
  kgx_chart_free(chart);
  kgx_window_stop_headless(win);
  kgx_window_free(win);
  kgx_theme_free(dark);
  kgx_theme_free(light);
  return 0;
}
