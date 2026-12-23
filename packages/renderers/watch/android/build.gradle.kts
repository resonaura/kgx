// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
// A library for the app of a watch. The app that includes it brings the versions of the plugins.
plugins {
  id("com.android.library")
  id("org.jetbrains.kotlin.plugin.compose")
}

group = "dev.kazumigx"

android {
  namespace = "dev.kazumigx.watch"
  // Compose 1.13 asks everything that uses it for this one.
  compileSdk { version = release(37) { minorApiLevel = 1 } }
  defaultConfig { minSdk = 30 }
  buildFeatures { compose = true }
}

kotlin { explicitApi() }

dependencies {
  api("androidx.wear.compose:compose-foundation:1.7.2")
  implementation("androidx.compose.foundation:foundation:1.13.1")
  implementation("androidx.wear:wear:1.4.0")
}
