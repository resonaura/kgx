// swift-tools-version: 5.9
// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
import PackageDescription

let package = Package(
  name: "KgxWatch",
  platforms: [.watchOS(.v10)],
  products: [.library(name: "KgxWatch", targets: ["KgxWatch"])],
  targets: [
    .target(name: "KgxWatch"),
    .testTarget(name: "KgxWatchTests", dependencies: ["KgxWatch"]),
  ]
)
