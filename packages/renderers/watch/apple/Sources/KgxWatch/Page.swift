/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import SwiftUI

/// A list of tiles that the crown scrolls, with how old it is on top when that matters.
public struct WatchPage<Content: View>: View {
  private let title: String
  private let age: String?
  private let content: Content

  public init(title: String, age: String? = nil, @ViewBuilder content: () -> Content) {
    self.title = title
    self.age = age
    self.content = content()
  }

  public var body: some View {
    ScrollView {
      LazyVStack(alignment: .leading, spacing: WatchSize.gap) {
        if let age { WatchAge(age) }
        content
      }
      .padding(.horizontal, 2)
    }
    .navigationTitle(title)
  }
}

/// Says that a picture is old. A clock and words, and not only a paler colour.
public struct WatchAge: View {
  @Environment(\.watchTheme) private var theme
  private let text: String

  public init(_ text: String) { self.text = text }

  public var body: some View {
    Label(text, systemImage: "clock.arrow.circlepath")
      .font(.system(size: WatchSize.caption))
      .foregroundStyle(theme.warning)
      .padding(.horizontal, WatchSize.inset)
      .padding(.vertical, 4)
  }
}

/// The name of a part of a page.
public struct WatchHeading: View {
  @Environment(\.watchTheme) private var theme
  private let text: String

  public init(_ text: String) { self.text = text }

  public var body: some View {
    Text(text)
      .font(.system(size: WatchSize.caption, weight: .semibold))
      .foregroundStyle(theme.textSecondary)
      .padding(.top, WatchSize.gap)
      .padding(.horizontal, WatchSize.inset)
      .accessibilityAddTraits(.isHeader)
  }
}

/// What a person has to say yes to. The answer that changes nothing comes to the finger first.
public struct WatchAsk: ViewModifier {
  let title: String
  let yes: String
  @Binding var shown: Bool
  let agreed: () -> Void

  public func body(content: Content) -> some View {
    content.confirmationDialog(title, isPresented: $shown, titleVisibility: .visible) {
      Button("Cancel", role: .cancel) {}
      Button(yes, role: .destructive, action: agreed)
    }
  }
}

extension View {
  public func watchAsk(
    _ title: String, yes: String, isPresented: Binding<Bool>, agreed: @escaping () -> Void
  ) -> some View {
    modifier(WatchAsk(title: title, yes: yes, shown: isPresented, agreed: agreed))
  }
}
