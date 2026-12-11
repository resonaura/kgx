/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

#include <iostream>

#include "kgx.hpp"

int main() {
  auto theme = kgx::Theme::load("mizu", "dark");
  auto chart = kgx::Chart::from_json(
      R"({"kind":"line","width":640,"height":360,"title":"C++17 Mizu Chart","series":[{"name":"loss","y":[1.8,1.1,0.6,0.3]}]})",
      &theme);
  auto svg = chart.to_svg();
  auto png = chart.to_png(2.0f);
  std::cout << "Rendered SVG (" << svg.size() << " bytes) and PNG (" << png.size()
            << " bytes) with KazumiGX C++ v" << kgx::version_string() << "\n";
  return 0;
}
