/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import XCTest
@testable import KgxWatch

final class NoteTests: XCTestCase {
  func testEveryNoteHasWordsAndASymbolOfItsOwn() {
    let notes: [WatchNote] = [.working("Sending"), .done("Done"), .trouble("Could not tell")]
    XCTAssertEqual(notes.map(\.text), ["Sending", "Done", "Could not tell"])
    XCTAssertEqual(Set(notes.map(\.symbol)).count, notes.count)
  }

  func testWhatAFingerHitsIsLargeEnough() {
    XCTAssertGreaterThanOrEqual(WatchSize.tileHeight, WatchSize.target)
  }
}
