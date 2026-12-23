# SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
Pod::Spec.new do |s|
  s.name          = 'KgxWatch'
  s.version       = '0.1.0'
  s.summary       = 'KazumiGX controls for watchOS'
  s.homepage      = 'https://github.com/resonaura/kgx'
  s.license       = 'Apache-2.0'
  s.author        = 'Andrii Vynohradov'
  s.source        = { :path => '.' }
  s.platforms     = { :watchos => '10.0' }
  s.swift_version = '5.9'
  s.frameworks    = 'SwiftUI'
  s.source_files  = 'Sources/KgxWatch/*.swift'
end
