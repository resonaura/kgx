/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

#pragma once

#include <array>
#include <cstdint>
#include <vector>

namespace kgx::icons {

struct AllBaseLayersOutput {
  int width = 0;
  int height = 0;
  int bodySize = 0;
  bool isFill = false;
  bool segmented = false;
  std::vector<uint8_t> defaultRgba;
  std::vector<uint8_t> darkRgba;
  std::vector<uint8_t> clearSemanticRgba;
  std::vector<uint8_t> tintedSemanticRgba;
};

std::vector<uint8_t> maskOpaqueBodyCpp(
    const std::vector<float>& bodyFloat,
    int bodySize,
    int targetSize,
    float tileFraction);

AllBaseLayersOutput renderAllBaseLayersCpp(
    const uint8_t* sourcePremulRgba,
    int sourceWidth,
    int sourceHeight,
    int targetSize,
    float tileFraction);

std::vector<uint8_t> compositeSemanticCpp(
    const uint8_t* semanticRgba,
    int width,
    int height,
    bool isTinted,
    bool isDark,
    const std::array<float, 3>& accentRgb,
    float tileFraction,
    int displaySize);

}  // namespace kgx::icons
