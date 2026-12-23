// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
import KgxWatch
import SwiftUI

/// The timers on a wrist: a tap starts and pauses, `more` opens the length for the crown.
public struct TimersPage: View {
  private let glance: TimerGlance
  private let send: (TimerOrder) -> Void
  @State private var opened: String?

  public init(glance: TimerGlance, send: @escaping (TimerOrder) -> Void) {
    self.glance = glance
    self.send = send
  }

  public var body: some View {
    // The system draws it again every second, also when the wrist is down and it may.
    TimelineView(.periodic(from: .now, by: 1)) { context in
      let now = context.date.timeIntervalSince1970 * 1000
      WatchPage(title: "Timers") {
        ForEach(glance.timers) { timer in
          WatchTile(
            symbol: "timer", title: timer.name, detail: timer.words(at: now),
            on: timer.phase(at: now) == .running,
            press: { send(timer.next(at: Date.now.timeIntervalSince1970 * 1000)) },
            more: { opened = timer.id })
        }
      }
    }
    .navigationDestination(item: $opened) { id in
      if let timer = glance.timers.first(where: { $0.id == id }) {
        WatchDial(
          title: timer.name, value: timer.length / 60_000, in: 1...180, step: 1,
          format: { "\(Int($0.rounded())) min" },
          settled: { send(TimerOrder(id: id, want: .length, length: $0.rounded() * 60_000)) })
      }
    }
  }
}
