// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
pluginManagement {
  repositories {
    google()
    mavenCentral()
    gradlePluginPortal()
  }
  plugins {
    id("com.android.library") version "9.2.0"
    id("org.jetbrains.kotlin.plugin.compose") version "2.3.0"
    id("org.jetbrains.kotlin.plugin.serialization") version "2.3.0"
  }
}

dependencyResolutionManagement {
  repositories {
    google()
    mavenCentral()
  }
}

rootProject.name = "kgx-timers"
include(":kgx-watch")
project(":kgx-watch").projectDir = file("../../../../packages/renderers/watch/android")
