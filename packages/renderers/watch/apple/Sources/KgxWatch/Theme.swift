/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import SwiftUI

/// The colours of a KGX theme on a wrist. `standard` is in `Tokens.swift`; an app with a theme of
/// its own writes another with `@kgx/watch` and sets it for everything inside.
public struct WatchTheme: Sendable {
  public let accent, accentForeground: Color
  public let textPrimary, textSecondary: Color
  public let success, warning, critical: Color
  public let tile, tilePressed: Color

  public init(
    accent: Color, accentForeground: Color, textPrimary: Color, textSecondary: Color,
    success: Color, warning: Color, critical: Color, tile: Color, tilePressed: Color
  ) {
    self.accent = accent
    self.accentForeground = accentForeground
    self.textPrimary = textPrimary
    self.textSecondary = textSecondary
    self.success = success
    self.warning = warning
    self.critical = critical
    self.tile = tile
    self.tilePressed = tilePressed
  }
}

private struct WatchThemeKey: EnvironmentKey {
  static let defaultValue = WatchTheme.standard
}

extension EnvironmentValues {
  public var watchTheme: WatchTheme {
    get { self[WatchThemeKey.self] }
    set { self[WatchThemeKey.self] = newValue }
  }
}

/// What became of the last thing that a person did. It is never only a colour.
public enum WatchNote: Equatable, Sendable {
  case working(String)
  case done(String)
  case trouble(String)

  var text: String {
    switch self {
    case .working(let text), .done(let text), .trouble(let text): return text
    }
  }

  var symbol: String {
    switch self {
    case .working: return "ellipsis"
    case .done: return "checkmark"
    case .trouble: return "exclamationmark.triangle.fill"
    }
  }

  func color(_ theme: WatchTheme) -> Color {
    switch self {
    case .working: return theme.textSecondary
    case .done: return theme.success
    case .trouble: return theme.warning
    }
  }
}
