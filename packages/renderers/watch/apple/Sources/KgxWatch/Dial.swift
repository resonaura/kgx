/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import SwiftUI

/// A value that the crown turns. The ring follows at once; `settled` is called when the crown has
/// been still for a moment, with where it stopped and with nothing in between.
public struct WatchDial: View {
  @Environment(\.watchTheme) private var theme
  @Environment(\.accessibilityReduceMotion) private var still
  @FocusState private var focused: Bool

  private let title: String
  private let range: ClosedRange<Double>
  private let step: Double
  private let start: Double
  private let ready: Bool
  private let note: WatchNote?
  private let format: (Double) -> String
  private let settled: (Double) -> Void

  @State private var turned: Double
  @State private var pending: Task<Void, Never>?

  /// How long the crown has to be still.
  private static let quiet = Duration.milliseconds(350)

  public init(
    title: String, value: Double, in range: ClosedRange<Double>, step: Double, ready: Bool = true,
    note: WatchNote? = nil, format: @escaping (Double) -> String, settled: @escaping (Double) -> Void
  ) {
    self.title = title
    self.range = range
    self.step = step
    self.start = value
    self.ready = ready
    self.note = note
    self.format = format
    self.settled = settled
    _turned = State(initialValue: value)
  }

  private var part: Double {
    let length = range.upperBound - range.lowerBound
    return length > 0 ? (turned - range.lowerBound) / length : 0
  }

  public var body: some View {
    ZStack {
      ring(1).stroke(theme.tile, style: StrokeStyle(lineWidth: 10, lineCap: .round))
      ring(part).stroke(theme.accent, style: StrokeStyle(lineWidth: 10, lineCap: .round))
        .animation(still ? nil : .easeOut(duration: 0.12), value: part)
      VStack(spacing: 2) {
        Text(format(turned))
          .font(.system(size: WatchSize.value, weight: .semibold, design: .rounded))
          .monospacedDigit()
          .minimumScaleFactor(0.5)
          .lineLimit(1)
          .foregroundStyle(theme.textPrimary)
        Text(note?.text ?? title)
          .font(.system(size: WatchSize.caption))
          .foregroundStyle(note?.color(theme) ?? theme.textSecondary)
          .multilineTextAlignment(.center)
          .lineLimit(2)
      }
      .padding(18)
    }
    .aspectRatio(1, contentMode: .fit)
    .focusable(ready)
    .focused($focused)
    .digitalCrownRotation(
      $turned, from: range.lowerBound, through: range.upperBound, by: step,
      sensitivity: .medium, isContinuous: false, isHapticFeedbackEnabled: true)
    .onAppear { focused = true }
    .onChange(of: turned) { _, next in wait(for: next) }
    // Something else moved it. A crown that turns now wins.
    .onChange(of: start) { _, next in if pending == nil { turned = next } }
    .onDisappear(perform: finish)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(title)
    .accessibilityValue(note.map { "\(format(turned)), \($0.text)" } ?? format(turned))
    .accessibilityAdjustableAction { direction in
      guard ready else { return }
      let next = turned + (direction == .increment ? step : -step)
      turned = min(range.upperBound, max(range.lowerBound, next))
    }
  }

  private func ring(_ part: Double) -> some Shape {
    Circle().trim(from: 0, to: 0.75 * min(1, max(0, part))).rotation(.degrees(135))
  }

  private func wait(for next: Double) {
    pending?.cancel()
    // It is where the device is: this came from the home and not from the crown.
    guard abs(next - start) > step / 100 else {
      pending = nil
      return
    }
    pending = Task { @MainActor in
      try? await Task.sleep(for: Self.quiet)
      guard !Task.isCancelled else { return }
      pending = nil
      settled(next)
    }
  }

  /// Leaving the page right after a turn still means the turn.
  private func finish() {
    guard let waiting = pending else { return }
    waiting.cancel()
    pending = nil
    settled(turned)
  }
}
