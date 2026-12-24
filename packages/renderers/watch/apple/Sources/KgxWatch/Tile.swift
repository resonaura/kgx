/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import SwiftUI

/// A thing and how it is, as large as the wrist is wide. A tap does what it says; `more` opens the
/// rest and is a button of its own, so that a tap is never a guess.
public struct WatchTile: View {
  @Environment(\.watchTheme) private var theme
  @Environment(\.isLuminanceReduced) private var ambient

  private let symbol: String
  private let title: String
  private let detail: String
  private let on: Bool
  private let ready: Bool
  private let note: WatchNote?
  private let hint: String?
  private let press: (() -> Void)?
  private let more: (() -> Void)?

  public init(
    symbol: String, title: String, detail: String, on: Bool = false, ready: Bool = true,
    note: WatchNote? = nil, hint: String? = nil, press: (() -> Void)? = nil, more: (() -> Void)? = nil
  ) {
    self.symbol = symbol
    self.title = title
    self.detail = detail
    self.on = on
    self.ready = ready
    self.note = note
    self.hint = hint
    self.press = press
    self.more = more
  }

  public var body: some View {
    HStack(spacing: 0) {
      Button { press?() } label: { face }
        .buttonStyle(.plain)
        .disabled(press == nil || !ready)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
        .accessibilityValue(note?.text ?? detail)
        .accessibilityHint(hint ?? "")
        .accessibilityAddTraits(on ? [.isSelected] : [])
      if let more {
        Button(action: more) {
          Image(systemName: "chevron.right")
            .font(.system(size: WatchSize.caption, weight: .semibold))
            .foregroundStyle(theme.textSecondary)
            .frame(width: WatchSize.target * 0.75, height: WatchSize.tileHeight)
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel("More about \(title)")
      }
    }
    .frame(minHeight: WatchSize.tileHeight)
    // In the ambient mode most of the display is off: a lit tile would stay in the glass.
    .background(
      RoundedRectangle(cornerRadius: WatchSize.tileRadius, style: .continuous)
        .fill(ambient ? Color.clear : on ? theme.tilePressed : theme.tile))
    .overlay {
      if ambient {
        RoundedRectangle(cornerRadius: WatchSize.tileRadius, style: .continuous)
          .strokeBorder(theme.tilePressed, lineWidth: 1)
      }
    }
  }

  private var face: some View {
    HStack(spacing: WatchSize.inset) {
      Image(systemName: symbol)
        .symbolVariant(on ? .fill : .none)
        .font(.system(size: WatchSize.icon))
        .foregroundStyle(on && !ambient ? theme.accent : theme.textSecondary)
        .frame(width: WatchSize.icon + 4)
      VStack(alignment: .leading, spacing: 1) {
        TileTitle(title)
          .foregroundStyle(theme.textPrimary)
        if let note {
          Label(note.text, systemImage: note.symbol)
            .labelStyle(.titleAndIcon)
            .font(.system(size: WatchSize.caption))
            .foregroundStyle(note.color(theme))
            .lineLimit(2)
        } else if !detail.isEmpty {
          Text(detail)
            .font(.system(size: WatchSize.caption))
            .foregroundStyle(theme.textSecondary)
            .lineLimit(1)
        }
      }
      Spacer(minLength: 0)
    }
    .padding(.leading, WatchSize.inset)
    // The arrow has room of its own around it.
    .padding(.trailing, more == nil ? WatchSize.inset : 0)
    .padding(.vertical, 6)
    .contentShape(Rectangle())
    .opacity(ready ? 1 : 0.6)
  }
}

/// A name on one or two lines. SwiftUI breaks a word that is wider than the line in the middle, so
/// the type gets a little smaller for a long word on a small watch.
private struct TileTitle: View {
  private let title: String
  private let longest: String

  init(_ title: String) {
    self.title = title
    let words: [Substring] = title.split(separator: " ")
    longest = String(words.max { $0.count < $1.count } ?? "")
  }

  var body: some View {
    ViewThatFits(in: .horizontal) {
      line(WatchSize.text)
      line(WatchSize.text * 0.88)
      line(WatchSize.text * 0.76)
    }
  }

  /// It asks for the width of the longest word, and takes all that there is.
  private func line(_ size: CGFloat) -> some View {
    ZStack(alignment: .leading) {
      Text(longest).lineLimit(1).hidden()
      Text(title).lineLimit(2)
        .frame(minWidth: 0, idealWidth: 0, maxWidth: .infinity, alignment: .leading)
    }
    .font(.system(size: size, weight: .semibold))
  }
}
