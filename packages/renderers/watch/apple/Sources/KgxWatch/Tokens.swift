/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// Written by @kgx/watch from the theme. Do not edit.
import SwiftUI

extension WatchTheme {
  /// The theme `base`.
  public static let standard = WatchTheme(
    accent: Color(.sRGB, red: 0.8941, green: 0.8941, blue: 0.8941, opacity: 1.0000),
    accentForeground: Color(.sRGB, red: 0.0353, green: 0.0353, blue: 0.0353, opacity: 1.0000),
    textPrimary: Color(.sRGB, red: 0.9569, green: 0.9569, blue: 0.9569, opacity: 1.0000),
    textSecondary: Color(.sRGB, red: 0.7882, green: 0.7882, blue: 0.7882, opacity: 1.0000),
    success: Color(.sRGB, red: 0.0627, green: 0.7255, blue: 0.5059, opacity: 1.0000),
    warning: Color(.sRGB, red: 0.9608, green: 0.6196, blue: 0.0431, opacity: 1.0000),
    critical: Color(.sRGB, red: 0.9373, green: 0.2667, blue: 0.2667, opacity: 1.0000),
    tile: Color(.sRGB, red: 1.0000, green: 1.0000, blue: 1.0000, opacity: 0.1412),
    tilePressed: Color(.sRGB, red: 1.0000, green: 1.0000, blue: 1.0000, opacity: 0.2392)
  )
}

enum WatchSize {
  static let tileRadius: CGFloat = 18
  static let tileHeight: CGFloat = 56
  static let gap: CGFloat = 6
  static let inset: CGFloat = 10
  static let title: CGFloat = 16
  static let text: CGFloat = 15
  static let caption: CGFloat = 13
  static let value: CGFloat = 34
  static let icon: CGFloat = 20
  static let target: CGFloat = 44
}
