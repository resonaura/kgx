/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * C99 smoke test verifying `include/kgx.h` links and runs cleanly against `libkgx_c`.
 */

#include <assert.h>
#include <stdio.h>
#include <string.h>

#include "kgx.h"

int main(void) {
  assert(kgx_abi_version() == KGX_ABI_VERSION);
  assert(kgx_version_string() != NULL);

  kgx_theme_t *theme = kgx_theme_load("mizu", "dark");
  assert(theme != NULL);

  uint8_t r = 99, g = 99, b = 99;
  double a = 0.0;
  assert(kgx_theme_color_rgba(theme, "background", &r, &g, &b, &a) == KGX_OK);
  assert(r == 0 && g == 0 && b == 0);

  const char *spec =
      "{\"kind\":\"bar\",\"width\":320,\"height\":200,\"title\":\"C99 Smoke\","
      "\"categories\":[\"A\",\"B\"],\"series\":[{\"name\":\"s\",\"y\":[10,25]}]}";
  kgx_chart_t *chart = kgx_chart_from_json(spec, theme);
  assert(chart != NULL);

  char *svg = kgx_chart_render_svg(chart);
  assert(svg != NULL && strstr(svg, "C99 Smoke") != NULL);
  kgx_string_free(svg);

  kgx_bytes_t png = kgx_chart_render_png(chart, 1.0f);
  assert(png.data != NULL && png.len > 64 && png.data[0] == 0x89 && png.data[1] == 'P');
  kgx_bytes_free(png);

  kgx_bytes_t pdf = kgx_chart_render_pdf(chart);
  assert(pdf.data != NULL && pdf.len > 64 && memcmp(pdf.data, "%PDF-1.4\n", 9) == 0);
  kgx_bytes_free(pdf);

  kgx_rgba_t rgba = kgx_chart_render_rgba(chart, 1.0f);
  assert(rgba.data != NULL && rgba.width == 320 && rgba.height == 200);

  kgx_window_t *win = kgx_window_new("{\"title\":\"C99 Window\",\"width\":640,\"height\":400}", true);
  assert(win != NULL);
  const char *batch =
      "[[\"createElement\",1,\"div\"],[\"createElement\",2,\"img\"],"
      "[\"appendChild\",1,2],[\"setRoot\",1]]";
  assert(kgx_window_apply_batch(win, batch) == KGX_OK);
  assert(kgx_window_set_image_rgba(win, 2, rgba.width, rgba.height, rgba.data, rgba.len) == KGX_OK);
  assert(kgx_window_tick(win) == 1);
  kgx_window_stop_headless(win);
  assert(kgx_window_tick(win) == 0);

  kgx_rgba_free(rgba);
  kgx_window_free(win);
  kgx_chart_free(chart);
  kgx_theme_free(theme);

  printf("kgx_c C99 smoke ok (abi v%u, version %s)\n", kgx_abi_version(), kgx_version_string());
  return 0;
}
