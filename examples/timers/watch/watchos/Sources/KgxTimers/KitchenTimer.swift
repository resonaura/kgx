// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
import Foundation

/// A timer as `src/timers.ts` tells it. `watch/vectors.json` holds both to the same answers.
public struct KitchenTimer: Codable, Equatable, Identifiable, Sendable {
  public enum Phase: String, Codable, Sendable { case ready, running, paused, done }

  public let id: String
  public let name: String
  /// Milliseconds, like every time here.
  public let length: Double
  public let left: Double
  public let endsAt: Double?

  public func left(at now: Double) -> Double {
    max(0, endsAt.map { $0 - now } ?? left)
  }

  public func phase(at now: Double) -> Phase {
    let rest = left(at: now)
    if rest == 0 { return .done }
    if endsAt != nil { return .running }
    return rest == length ? .ready : .paused
  }

  public func next(at now: Double) -> TimerOrder {
    switch phase(at: now) {
    case .ready, .paused: TimerOrder(id: id, want: .run)
    case .running: TimerOrder(id: id, want: .pause)
    case .done: TimerOrder(id: id, want: .reset)
    }
  }

  public func words(at now: Double) -> String {
    let rest = Self.clock(left(at: now))
    switch phase(at: now) {
    case .ready: return "Ready, \(rest)"
    case .running: return "Running, \(rest)"
    case .paused: return "Paused, \(rest)"
    case .done: return "Done"
    }
  }

  public static func clock(_ milliseconds: Double) -> String {
    let seconds = Int((milliseconds / 1000).rounded(.up))
    let (hours, minutes, rest) = (seconds / 3600, seconds / 60 % 60, seconds % 60)
    return hours > 0
      ? String(format: "%d:%02d:%02d", hours, minutes, rest)
      : String(format: "%d:%02d", minutes, rest)
  }
}

/// What the watch asks for. The phone decides and answers with the timers as they are then.
public struct TimerOrder: Codable, Equatable, Sendable {
  public enum Want: String, Codable, Sendable { case run, pause, reset, length }

  public let id: String
  public let want: Want
  public let length: Double?

  public init(id: String, want: Want, length: Double? = nil) {
    self.id = id
    self.want = want
    self.length = length
  }
}

public struct TimerGlance: Codable, Equatable, Sendable {
  public let v: Int
  public let timers: [KitchenTimer]
}
