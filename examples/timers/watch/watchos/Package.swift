// swift-tools-version: 5.9
// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
import PackageDescription

// SwiftPM tells local packages apart by the name of their folder, so this one is not `apple` too.
let package = Package(
  name: "KgxTimers",
  platforms: [.watchOS(.v10)],
  products: [.library(name: "KgxTimers", targets: ["KgxTimers"])],
  dependencies: [.package(name: "KgxWatch", path: "../../../../packages/renderers/watch/apple")],
  targets: [
    .target(name: "KgxTimers", dependencies: ["KgxWatch"]),
    .testTarget(name: "KgxTimersTests", dependencies: ["KgxTimers"]),
  ]
)
