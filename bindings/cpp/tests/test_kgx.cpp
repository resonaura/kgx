/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

#include <cassert>
#include <iostream>

#include "kgx.hpp"

int main() {
  assert(kgx::abi_version() == KGX_ABI_VERSION);
  assert(!kgx::version_string().empty());

  auto theme = kgx::Theme::load("mizu", "dark");
  auto bg = theme.color_rgba("background");
  assert(bg.r == 0 && bg.g == 0 && bg.b == 0);
  auto rt = kgx::Theme::from_json(theme.to_json());
  assert(rt.color_rgba("background").r == 0);

  auto chart = kgx::Chart::from_json(
      R"({"kind":"scatter","width":400,"height":240,"title":"C++ Test","trendline":true,"series":[{"name":"pts","x":[1,2,3,4],"y":[2,4,6,8]}]})",
      &theme);
  auto svg = chart.to_svg();
  assert(svg.find("C++ Test") != std::string::npos);
  auto png = chart.to_png(1.0f);
  assert(png.size() > 64 && png[0] == 0x89 && png[1] == 'P');
  auto pdf = chart.to_pdf();
  assert(pdf.size() > 64 && pdf[0] == '%' && pdf[1] == 'P');
  auto rgba = chart.to_rgba(1.0f);
  assert(rgba.width == 400 && rgba.height == 240 && rgba.pixels.size() == 400u * 240u * 4u);

  kgx::Stream stream(R"({"capacity":8,"title":"C++ Stream"})", &theme);
  stream.push(0, {1.0, 2.0, 3.0, 4.0});
  assert(stream.len(0) == 4);
  assert(stream.to_svg().find("C++ Stream") != std::string::npos);

  kgx::Window win(R"({"title":"C++ Window","width":640,"height":400})", true);
  auto sz = win.size();
  assert(sz.width == 640.0 && sz.height == 400.0);
  win.apply_batch(
      R"([["createElement",1,"div"],["createElement",2,"text"],["setText",2,"Hello C++"],["createElement",3,"img"],["appendChild",1,2],["appendChild",1,3],["setRoot",1]])");
  win.set_image_rgba(3, rgba);
  assert(win.get_text_json().find("Hello C++") != std::string::npos);
  assert(win.tick());
  win.stop_headless();
  assert(!win.tick());

  // Verify error propagation
  bool threw = false;
  try {
    (void)kgx::Theme::load("nonexistent-theme");
  } catch (const kgx::Error&) {
    threw = true;
  }
  assert(threw);

  std::cout << "kgx_cpp tests passed (abi v" << kgx::abi_version() << ")\n";
  return 0;
}
