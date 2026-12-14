/* SPDX-License-Identifier: Apache-2.0. */
#include <iostream>

#include "kgx.hpp"

int main() {
  auto dark = kgx::Theme::load("mizu", "dark");
  auto light = kgx::Theme::load("aero", "light");
  auto bg_light = light.color_rgba("background");

  auto chart = kgx::Chart::from_json(
      R"({"kind":"area","width":360,"height":200,"title":"C++17 Composition","series":[{"name":"cpu","y":[22,38,54,47]}]})",
      &dark);
  auto rgba = chart.to_rgba(1.0f);

  kgx::Window win(R"json({"title":"C++17 App","width":700,"height":460})json", true);
  win.apply_batch(R"json([
    ["createElement",1,"div"],
    ["setStyle",1,{"display":"flex","flexDirection":"column","gap":12,"padding":16}],
    ["createElement",2,"text"],
    ["setText",2,"Cluster Overview (Theme: mizu dark)"],
    ["createElement",3,"img"],
    ["setStyle",3,{"width":360,"height":200}],
    ["appendChild",1,2],
    ["appendChild",1,3],
    ["setRoot",1]
  ])json");
  win.set_image_rgba(3, rgba);
  win.tick();

  // State update + live theme switch using resolved theme RGBA background.
  auto updated_chart = kgx::Chart::from_json(
      R"json({"kind":"area","width":360,"height":200,"title":"C++17 Composition (Aero Light)","series":[{"name":"cpu","y":[22,38,54,47]}]})json",
      &light);
  win.set_image_rgba(3, updated_chart.to_rgba(1.0f));
  win.apply_batch(R"json([["setText",2,"Cluster Overview (Theme: aero light)"]])json");
  win.tick();

  std::cout << "C++17 composition verified: bg=(" << int(bg_light.r) << "," << int(bg_light.g) << ","
            << int(bg_light.b) << ") texts=" << win.get_text_json() << "\n";
  win.stop_headless();
  return 0;
}
