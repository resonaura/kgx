# SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
Pod::Spec.new do |s|
  s.name           = 'KgxGlass'
  s.version        = '0.1.0'
  s.summary        = 'Blur that grows, and lists that fade at their ends'
  s.homepage       = 'https://github.com/resonaura/kgx'
  s.license        = 'Apache-2.0'
  s.author         = 'KazumiGX contributors'
  s.source         = { :path => '.' }
  s.platforms      = { :ios => '16.0', :tvos => '16.0' }
  s.swift_version  = '5.9'
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'UIKit'
  s.source_files   = '*.swift'
end
