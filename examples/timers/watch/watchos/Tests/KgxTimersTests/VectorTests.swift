// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
import Foundation
import XCTest

@testable import KgxTimers

final class VectorTests: XCTestCase {
  private struct Vector: Decodable {
    let now: Double
    let timer: KitchenTimer
    let phase: KitchenTimer.Phase
    let words: String
    let next: TimerOrder
  }

  func testAnswersAsTheReferenceDoes() throws {
    let file = URL(fileURLWithPath: #filePath)
      .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
      .deletingLastPathComponent().appendingPathComponent("vectors.json")
    let vectors = try JSONDecoder().decode([Vector].self, from: Data(contentsOf: file))
    XCTAssertFalse(vectors.isEmpty)
    for vector in vectors {
      XCTAssertEqual(vector.timer.phase(at: vector.now), vector.phase, vector.words)
      XCTAssertEqual(vector.timer.words(at: vector.now), vector.words)
      XCTAssertEqual(vector.timer.next(at: vector.now), vector.next, vector.words)
    }
  }
}
